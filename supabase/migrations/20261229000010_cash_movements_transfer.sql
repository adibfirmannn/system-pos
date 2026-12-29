-- Tip saat checkout mengikuti cara bayar nota: Tunai, QRIS, atau Transfer.
BEGIN;

ALTER TABLE public.cash_movements DROP CONSTRAINT IF EXISTS chk_cash_movements_metode;
ALTER TABLE public.cash_movements
  ADD CONSTRAINT chk_cash_movements_metode CHECK (metode IN ('Tunai', 'QRIS', 'Transfer'));

-- Satu tip per nota: replay/klik ganda tidak membuat tip dobel untuk nota yang sama
CREATE UNIQUE INDEX IF NOT EXISTS uq_cash_movements_tip_transaction
  ON public.cash_movements (transaction_id)
  WHERE tipe = 'Tip' AND transaction_id IS NOT NULL;

COMMIT;

NOTIFY pgrst, 'reload schema';
