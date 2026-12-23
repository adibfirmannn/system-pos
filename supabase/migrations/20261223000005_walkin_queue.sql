-- G-02: papan antrean walk-in dan status kursi.
--
-- * walkin_queue        : satu baris per tamu walk-in. Nomor urut harian
--                         (queue_date + queue_no, zona Asia/Jakarta) dibuat di
--                         tablet; aman selama satu tablet (opsi A).
--                         preferred_barber_id NULL = "siapa saja".
--                         barber_id = kapster yang benar-benar melayani.
-- * barbers.is_on_break : status Istirahat. "Sedang Cukur" diturunkan dari
--                         walkin_queue (status Serving), tidak disimpan.
-- * RPC set_barber_break: Kasir hanya boleh membaca barbers (RLS), jadi
--                         ubah status istirahat lewat RPC yang hanya
--                         menyentuh kolom is_on_break.

BEGIN;

ALTER TABLE barbers ADD COLUMN IF NOT EXISTS is_on_break BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS walkin_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_date DATE NOT NULL,
  queue_no INTEGER NOT NULL,
  customer_name VARCHAR(150),
  service_id UUID REFERENCES services(id),
  preferred_barber_id UUID REFERENCES barbers(id),
  barber_id UUID REFERENCES barbers(id),
  status VARCHAR(20) NOT NULL DEFAULT 'Waiting',
  transaction_id UUID REFERENCES transactions(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  called_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_walkin_queue_status CHECK (status IN ('Waiting', 'Serving', 'Done', 'Cancelled')),
  CONSTRAINT chk_walkin_queue_no CHECK (queue_no > 0),
  CONSTRAINT uq_walkin_queue_date_no UNIQUE (queue_date, queue_no)
);

CREATE INDEX IF NOT EXISTS idx_walkin_queue_date_status ON walkin_queue (queue_date, status);

ALTER TABLE walkin_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Manage walkin queue based on role" ON walkin_queue;
CREATE POLICY "Manage walkin queue based on role" ON walkin_queue
  FOR ALL TO authenticated
  USING (get_current_user_role()::text IN ('Owner/Manager', 'Kasir/Front Desk'))
  WITH CHECK (get_current_user_role()::text IN ('Owner/Manager', 'Kasir/Front Desk'));

-- Status istirahat kapster, boleh untuk Owner dan Kasir.
CREATE OR REPLACE FUNCTION set_barber_break(p_barber_id UUID, p_on_break BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- IS NOT TRUE: role NULL (JWT tanpa user_metadata.role) juga ditolak
  IF (get_current_user_role()::text IN ('Owner/Manager', 'Kasir/Front Desk')) IS NOT TRUE THEN
    RAISE EXCEPTION 'Tidak punya izin mengubah status kapster.' USING ERRCODE = '42501';
  END IF;

  UPDATE barbers SET is_on_break = p_on_break WHERE id = p_barber_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kapster % tidak ditemukan.', p_barber_id USING ERRCODE = 'P0002';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION set_barber_break(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION set_barber_break(UUID, BOOLEAN) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
