-- Catatan tip kapster dan kas keluar (petty cash) per shift.
-- Satu tabel untuk semua uang yang keluar/masuk laci di luar penjualan, supaya tip
-- tidak tercampur omset (trigger total nota tidak disentuh) dan kas seharusnya saat
-- tutup shift bisa dihitung: modal + penjualan tunai + tip tunai - kas keluar.
BEGIN;

CREATE TABLE IF NOT EXISTS public.cash_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id uuid NOT NULL REFERENCES public.cash_shifts(id),
  tipe varchar(20) NOT NULL,
  amount numeric(12,2) NOT NULL,
  metode varchar(10) NOT NULL DEFAULT 'Tunai',
  barber_id uuid REFERENCES public.barbers(id),
  transaction_id uuid REFERENCES public.transactions(id),
  keterangan text,
  operator_name varchar(100),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_cash_movements_tipe CHECK (tipe IN ('Tip', 'Kas Keluar')),
  CONSTRAINT chk_cash_movements_amount CHECK (amount > 0),
  CONSTRAINT chk_cash_movements_metode CHECK (metode IN ('Tunai', 'QRIS')),
  -- Tip wajib untuk satu kapster
  CONSTRAINT chk_cash_movements_tip_barber CHECK (tipe <> 'Tip' OR barber_id IS NOT NULL),
  -- Kas keluar selalu uang tunai dari laci dan wajib ada keterangan
  CONSTRAINT chk_cash_movements_expense CHECK (
    tipe <> 'Kas Keluar' OR (metode = 'Tunai' AND barber_id IS NULL AND length(trim(coalesce(keterangan, ''))) > 0)
  )
);

CREATE INDEX IF NOT EXISTS idx_cash_movements_shift_id
  ON public.cash_movements (shift_id, created_at);
CREATE INDEX IF NOT EXISTS idx_cash_movements_barber_id
  ON public.cash_movements (barber_id, created_at DESC)
  WHERE barber_id IS NOT NULL;

ALTER TABLE public.cash_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read cash movements" ON public.cash_movements;
CREATE POLICY "Read cash movements" ON public.cash_movements
  FOR SELECT TO authenticated
  USING ((get_current_user_role())::text IN ('Owner/Manager', 'Kasir/Front Desk'));

-- Kasir dan Owner boleh mencatat. Tidak ada UPDATE/DELETE: catatan uang tidak diubah,
-- salah catat dikoreksi Owner di luar aplikasi (sama seperti transaksi yang tidak dihapus).
DROP POLICY IF EXISTS "Insert cash movements" ON public.cash_movements;
CREATE POLICY "Insert cash movements" ON public.cash_movements
  FOR INSERT TO authenticated
  WITH CHECK ((get_current_user_role())::text IN ('Owner/Manager', 'Kasir/Front Desk'));

GRANT SELECT, INSERT ON public.cash_movements TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
