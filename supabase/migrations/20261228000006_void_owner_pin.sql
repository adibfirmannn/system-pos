-- G-08: Void nota wajib PIN Owner.
--
-- * owner_pins            : hash PIN (bcrypt, pgcrypto) per user Owner. RLS aktif tanpa
--                           policy, jadi client tidak bisa membaca hash; hanya RPC di bawah.
-- * void_pin_attempts     : catatan percobaan PIN untuk penguncian (5 salah / 15 menit).
-- * set_owner_pin         : Owner mengatur PIN 6 digit. Ganti PIN yang sudah ada wajib PIN lama
--                           (semua Owner berbagi satu akun Auth terminal, jadi auth.uid() tidak
--                           bisa membedakan Owner; PIN lama mencegah sesi terbuka mengganti PIN orang lain).
-- * has_owner_pin         : apakah sudah ada PIN Owner aktif (untuk pesan di layar).
-- * void_transaction      : cek PIN, lalu ubah nota Done -> Voided. voided_by = Owner pemilik PIN.
-- * trg_guard_transaction_void : status Voided hanya boleh ditulis lewat void_transaction,
--                           dan nota Voided tidak bisa diaktifkan lagi.

BEGIN;

CREATE TABLE IF NOT EXISTS owner_pins (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  pin_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE owner_pins ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS void_pin_attempts (
  id BIGSERIAL PRIMARY KEY,
  transaction_id UUID,
  success BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE void_pin_attempts ENABLE ROW LEVEL SECURITY;

DROP FUNCTION IF EXISTS set_owner_pin(UUID, TEXT);

CREATE OR REPLACE FUNCTION set_owner_pin(p_user_id UUID, p_pin TEXT, p_old_pin TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF (get_current_user_role()::text = 'Owner/Manager') IS NOT TRUE THEN
    RAISE EXCEPTION 'Hanya Owner yang boleh mengatur PIN.' USING ERRCODE = '42501';
  END IF;
  IF p_pin IS NULL OR p_pin !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'PIN harus 6 digit angka.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_user_id AND role = 'Owner/Manager' AND is_active) THEN
    RAISE EXCEPTION 'User Owner tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;
  IF EXISTS (SELECT 1 FROM owner_pins WHERE user_id = p_user_id)
     AND NOT EXISTS (
       SELECT 1 FROM owner_pins
       WHERE user_id = p_user_id AND p_old_pin IS NOT NULL AND pin_hash = crypt(p_old_pin, pin_hash)
     ) THEN
    RAISE EXCEPTION 'PIN lama salah.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO owner_pins (user_id, pin_hash, updated_at)
  VALUES (p_user_id, crypt(p_pin, gen_salt('bf')), now())
  ON CONFLICT (user_id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash, updated_at = now();
END;
$$;

DROP FUNCTION IF EXISTS has_owner_pin();

-- p_user_id NULL = ada PIN Owner aktif mana pun; diisi = Owner itu sudah punya PIN.
CREATE OR REPLACE FUNCTION has_owner_pin(p_user_id UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM owner_pins p JOIN users u ON u.id = p.user_id
    WHERE u.role = 'Owner/Manager' AND u.is_active
      AND (p_user_id IS NULL OR p.user_id = p_user_id)
  );
$$;

-- Hasil: 'ok' | 'wrong_pin' | 'locked' | 'no_pin'.
-- PIN salah tidak di-RAISE supaya catatan percobaan gagal tidak ikut di-rollback.
CREATE OR REPLACE FUNCTION void_transaction(p_transaction_id UUID, p_reason TEXT, p_pin TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_tx transactions%ROWTYPE;
  v_owner UUID;
  v_last_ok TIMESTAMPTZ;
  v_fail INT;
BEGIN
  IF (get_current_user_role()::text IN ('Owner/Manager', 'Kasir/Front Desk')) IS NOT TRUE THEN
    RAISE EXCEPTION 'Tidak punya izin membatalkan nota.' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(btrim(p_reason), '') = '' THEN
    RAISE EXCEPTION 'Alasan void wajib diisi.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_tx FROM transactions WHERE id = p_transaction_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nota tidak ditemukan.' USING ERRCODE = 'P0002';
  END IF;
  IF v_tx.status <> 'Done' THEN
    RAISE EXCEPTION 'Hanya nota berstatus selesai yang bisa dibatalkan.' USING ERRCODE = '22023';
  END IF;
  IF (v_tx.created_at AT TIME ZONE 'Asia/Jakarta')::date <> (now() AT TIME ZONE 'Asia/Jakarta')::date THEN
    RAISE EXCEPTION 'Void hanya untuk nota hari ini.' USING ERRCODE = '22023';
  END IF;

  IF NOT has_owner_pin() THEN
    RETURN 'no_pin';
  END IF;

  -- Penguncian: hitung PIN salah dalam 15 menit terakhir sejak PIN benar terakhir
  SELECT max(created_at) INTO v_last_ok FROM void_pin_attempts WHERE success;
  SELECT count(*) INTO v_fail FROM void_pin_attempts
  WHERE NOT success
    AND created_at > now() - interval '15 minutes'
    AND (v_last_ok IS NULL OR created_at > v_last_ok);
  IF v_fail >= 5 THEN
    RETURN 'locked';
  END IF;

  SELECT p.user_id INTO v_owner
  FROM owner_pins p JOIN users u ON u.id = p.user_id
  WHERE u.role = 'Owner/Manager' AND u.is_active
    AND p_pin IS NOT NULL AND p.pin_hash = crypt(p_pin, p.pin_hash)
  LIMIT 1;

  IF v_owner IS NULL THEN
    INSERT INTO void_pin_attempts (transaction_id, success) VALUES (p_transaction_id, false);
    RETURN 'wrong_pin';
  END IF;

  INSERT INTO void_pin_attempts (transaction_id, success) VALUES (p_transaction_id, true);
  PERFORM set_config('app.void_via_rpc', 'on', true);
  UPDATE transactions
  SET status = 'Voided', voided_by = v_owner, voided_at = now(), void_reason = btrim(p_reason)
  WHERE id = p_transaction_id;
  PERFORM set_config('app.void_via_rpc', 'off', true);
  RETURN 'ok';
END;
$$;

CREATE OR REPLACE FUNCTION fn_guard_transaction_void()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'Voided' AND NEW.status IS DISTINCT FROM 'Voided' THEN
    RAISE EXCEPTION 'Nota yang sudah dibatalkan tidak bisa diaktifkan lagi.' USING ERRCODE = '42501';
  END IF;
  IF NEW.status = 'Voided'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'Voided')
     AND current_setting('app.void_via_rpc', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Void nota wajib lewat PIN Owner.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_transaction_void ON transactions;
CREATE TRIGGER trg_guard_transaction_void
BEFORE INSERT OR UPDATE OF status ON transactions
FOR EACH ROW EXECUTE FUNCTION fn_guard_transaction_void();

REVOKE ALL ON FUNCTION set_owner_pin(UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION has_owner_pin(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION void_transaction(UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_owner_pin(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION has_owner_pin(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION void_transaction(UUID, TEXT, TEXT) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
