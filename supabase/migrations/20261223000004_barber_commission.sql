-- G-03: kapster per item layanan + komisi dasar.
--
-- * barbers.commission_rate       : persen komisi per kapster (0-100).
-- * transaction_items.barber_id   : kapster yang mengerjakan layanan.
-- * transaction_items.commission_rate / commission_amount :
--     snapshot saat item ditulis, dihitung trigger server dari harga
--     services.harga_jual x quantity (sebelum diskon nota). Perubahan persen
--     kapster di kemudian hari tidak mengubah komisi transaksi lama.
-- * Satu baris per (transaksi, layanan, kapster): dua kapster boleh
--   mengerjakan layanan yang sama dalam satu nota.
-- * RPC get_barber_commission_report(start, end): rekap transaksi Done.
--
-- barber_id dibiarkan nullable agar transaksi lama dan antrean offline lama
-- tetap bisa masuk; di laporan muncul sebagai "Tanpa kapster".

BEGIN;

ALTER TABLE barbers ADD COLUMN IF NOT EXISTS commission_rate NUMERIC(5,2) NOT NULL DEFAULT 0;

ALTER TABLE transaction_items ADD COLUMN IF NOT EXISTS barber_id UUID REFERENCES barbers(id);
ALTER TABLE transaction_items ADD COLUMN IF NOT EXISTS commission_rate NUMERIC(5,2) NOT NULL DEFAULT 0;
ALTER TABLE transaction_items ADD COLUMN IF NOT EXISTS commission_amount NUMERIC(12,2) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_barbers_commission_rate') THEN
    ALTER TABLE barbers ADD CONSTRAINT chk_barbers_commission_rate
      CHECK (commission_rate >= 0 AND commission_rate <= 100);
  END IF;

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_transaction_items_tx_service') THEN
    ALTER TABLE transaction_items DROP CONSTRAINT uq_transaction_items_tx_service;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_transaction_items_tx_service_barber') THEN
    ALTER TABLE transaction_items ADD CONSTRAINT uq_transaction_items_tx_service_barber
      UNIQUE NULLS NOT DISTINCT (transaction_id, service_id, barber_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_transaction_items_barber_id ON transaction_items (barber_id);

-- Hitung komisi item di server (client tidak dipercaya).
CREATE OR REPLACE FUNCTION fn_calculate_item_commission()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_price NUMERIC(12,2);
BEGIN
  -- Rate di-snapshot saat insert, atau saat kapster item diganti.
  IF TG_OP = 'INSERT' OR NEW.barber_id IS DISTINCT FROM OLD.barber_id THEN
    IF NEW.barber_id IS NULL THEN
      NEW.commission_rate := 0;
    ELSE
      SELECT commission_rate INTO NEW.commission_rate FROM barbers WHERE id = NEW.barber_id;
      NEW.commission_rate := COALESCE(NEW.commission_rate, 0);
    END IF;
  ELSE
    NEW.commission_rate := OLD.commission_rate;
  END IF;

  SELECT harga_jual INTO v_price FROM services WHERE id = NEW.service_id;
  NEW.commission_amount := ROUND(COALESCE(v_price, NEW.price_at_sale) * NEW.quantity * NEW.commission_rate / 100);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_calculate_item_commission ON transaction_items;
CREATE TRIGGER trg_calculate_item_commission
  BEFORE INSERT OR UPDATE ON transaction_items
  FOR EACH ROW EXECUTE FUNCTION fn_calculate_item_commission();

-- Rekap komisi per kapster untuk rentang waktu [p_start, p_end).
CREATE OR REPLACE FUNCTION get_barber_commission_report(p_start TIMESTAMPTZ, p_end TIMESTAMPTZ)
RETURNS TABLE (
  barber_id UUID,
  barber_name TEXT,
  commission_rate NUMERIC,
  service_count BIGINT,
  gross_sales NUMERIC,
  commission_total NUMERIC
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT
    ti.barber_id,
    COALESCE(b.nama, 'Tanpa kapster')::TEXT AS barber_name,
    b.commission_rate,
    SUM(ti.quantity)::BIGINT AS service_count,
    SUM(ti.price_at_sale * ti.quantity) AS gross_sales,
    SUM(ti.commission_amount) AS commission_total
  FROM transaction_items ti
  JOIN transactions t ON t.id = ti.transaction_id
  LEFT JOIN barbers b ON b.id = ti.barber_id
  WHERE t.status = 'Done'
    AND t.created_at >= p_start
    AND t.created_at < p_end
  GROUP BY ti.barber_id, b.nama, b.commission_rate
  ORDER BY commission_total DESC, barber_name;
$$;

REVOKE ALL ON FUNCTION get_barber_commission_report(TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION get_barber_commission_report(TIMESTAMPTZ, TIMESTAMPTZ) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
