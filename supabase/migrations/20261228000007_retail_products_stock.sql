-- G-04 (sebagian): produk ritel dan stok barang.
-- Produk disimpan di tabel services (jenis = 'Produk') supaya katalog POS, keranjang,
-- antrean offline, dan trigger total nota tetap dipakai. Setiap perubahan stok dicatat
-- di stock_movements; kolom services.stok diperbarui otomatis dari catatan itu.
BEGIN;

-- 1. Kolom produk di services
ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS jenis varchar(10) NOT NULL DEFAULT 'Jasa',
  ADD COLUMN IF NOT EXISTS stok integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS stok_minimum integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_services_jenis') THEN
    ALTER TABLE public.services ADD CONSTRAINT chk_services_jenis CHECK (jenis IN ('Jasa', 'Produk'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_services_stok_minimum') THEN
    ALTER TABLE public.services ADD CONSTRAINT chk_services_stok_minimum CHECK (stok_minimum >= 0);
  END IF;
END $$;
-- Catatan: stok sengaja boleh minus. Penjualan offline baru mengurangi stok saat sinkron;
-- menolaknya akan mengkarantina transaksi yang sudah dibayar.

-- 2. Catatan pergerakan stok
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id),
  change integer NOT NULL,
  reason varchar(20) NOT NULL,
  transaction_id uuid REFERENCES public.transactions(id),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_stock_movements_change CHECK (change <> 0),
  CONSTRAINT chk_stock_movements_reason CHECK (reason IN ('Sale', 'Void', 'Restock', 'Adjustment'))
);

-- Satu catatan Sale/Void per (nota, produk): replay sinkron tidak menggandakan
CREATE UNIQUE INDEX IF NOT EXISTS uq_stock_movements_tx_service_reason
  ON public.stock_movements (transaction_id, service_id, reason)
  WHERE transaction_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_stock_movements_service_id
  ON public.stock_movements (service_id, created_at DESC);

ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read stock movements" ON public.stock_movements;
CREATE POLICY "Read stock movements" ON public.stock_movements
  FOR SELECT TO authenticated
  USING ((get_current_user_role())::text IN ('Owner/Manager', 'Kasir/Front Desk'));

-- Tambah stok / koreksi manual: Owner saja. Sale/Void hanya dari trigger.
DROP POLICY IF EXISTS "Owner adds manual stock movements" ON public.stock_movements;
CREATE POLICY "Owner adds manual stock movements" ON public.stock_movements
  FOR INSERT TO authenticated
  WITH CHECK (
    (get_current_user_role())::text = 'Owner/Manager'
    AND reason IN ('Restock', 'Adjustment')
    AND transaction_id IS NULL
  );

-- 3. Terapkan pergerakan ke services.stok
CREATE OR REPLACE FUNCTION public.fn_apply_stock_movement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE services SET stok = stok + NEW.change WHERE id = NEW.service_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_apply_stock_movement ON public.stock_movements;
CREATE TRIGGER trg_apply_stock_movement
  AFTER INSERT ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.fn_apply_stock_movement();

-- 4. Nota Done -> kurangi stok produk; nota Done -> Voided -> kembalikan stok
CREATE OR REPLACE FUNCTION public.fn_sync_transaction_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.status = 'Done' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'Done') THEN
    INSERT INTO stock_movements (service_id, change, reason, transaction_id)
    SELECT ti.service_id, -SUM(ti.quantity)::int, 'Sale', NEW.id
    FROM transaction_items ti
    JOIN services s ON s.id = ti.service_id
    WHERE ti.transaction_id = NEW.id AND s.jenis = 'Produk'
    GROUP BY ti.service_id
    ON CONFLICT (transaction_id, service_id, reason) WHERE transaction_id IS NOT NULL DO NOTHING;
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'Voided' AND OLD.status = 'Done' THEN
    INSERT INTO stock_movements (service_id, change, reason, transaction_id)
    SELECT sm.service_id, -sm.change, 'Void', NEW.id
    FROM stock_movements sm
    WHERE sm.transaction_id = NEW.id AND sm.reason = 'Sale'
    ON CONFLICT (transaction_id, service_id, reason) WHERE transaction_id IS NOT NULL DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_transaction_stock ON public.transactions;
CREATE TRIGGER trg_sync_transaction_stock
  AFTER INSERT OR UPDATE OF status ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.fn_sync_transaction_stock();

REVOKE ALL ON FUNCTION public.fn_apply_stock_movement() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fn_sync_transaction_stock() FROM PUBLIC;

GRANT SELECT, INSERT ON public.stock_movements TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
