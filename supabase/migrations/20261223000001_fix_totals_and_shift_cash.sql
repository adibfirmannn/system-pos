-- G-06: perbaiki hitungan total transaksi dan kas shift.
--
-- 1. transaction_items.quantity: client sudah mengirim kolom ini sejak awal, tapi
--    kolomnya tidak ada di DB -> insert item gagal (PGRST204) dan checkout online
--    selalu jatuh ke antrean offline.
-- 2. Unique (transaction_id, service_id): keranjang sudah menggabungkan layanan yang
--    sama ke quantity, jadi replay antrean bisa upsert item tanpa membuat duplikat.
-- 3. cash_shifts.operator_name: dikirim client saat buka shift, kolomnya belum ada.
-- 4. Trigger total: subtotal = SUM(harga_jual * quantity), bukan SUM(harga_jual).

BEGIN;

ALTER TABLE transaction_items
    ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_transaction_items_quantity') THEN
        ALTER TABLE transaction_items
            ADD CONSTRAINT chk_transaction_items_quantity CHECK (quantity > 0);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_transaction_items_tx_service') THEN
        ALTER TABLE transaction_items
            ADD CONSTRAINT uq_transaction_items_tx_service UNIQUE (transaction_id, service_id);
    END IF;
END $$;

ALTER TABLE cash_shifts
    ADD COLUMN IF NOT EXISTS operator_name VARCHAR(100);

CREATE INDEX IF NOT EXISTS idx_transactions_shift_id ON transactions (shift_id);

CREATE OR REPLACE FUNCTION fn_recalculate_and_validate_transaction_total()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_items_subtotal NUMERIC(12,2);
    v_discount_val NUMERIC(12,2) := 0.00;
    v_discount_type VARCHAR(20) := 'percentage';
    v_discount_amount NUMERIC(12,2) := 0.00;
    v_has_items BOOLEAN;
BEGIN
    -- Hanya hitung ulang transaksi berstatus 'Done'
    IF NEW.status = 'Done' THEN
        SELECT EXISTS (
            SELECT 1 FROM transaction_items WHERE transaction_id = NEW.id
        ) INTO v_has_items;

        IF v_has_items THEN
            -- Harga dari tabel services (bukan dari client), dikali quantity
            SELECT COALESCE(SUM(s.harga_jual * ti.quantity), 0.00) INTO v_items_subtotal
            FROM transaction_items ti
            JOIN services s ON ti.service_id = s.id
            WHERE ti.transaction_id = NEW.id;

            IF NEW.discount_id IS NOT NULL THEN
                SELECT nilai, tipe INTO v_discount_val, v_discount_type
                FROM discounts
                WHERE id = NEW.discount_id AND is_active = TRUE;

                IF FOUND THEN
                    IF v_discount_type = 'percentage' THEN
                        v_discount_amount := ROUND(v_items_subtotal * v_discount_val / 100);
                    ELSE
                        v_discount_amount := ROUND(v_discount_val);
                    END IF;
                END IF;
            END IF;

            -- Rupiah dibulatkan di server
            NEW.discount_amount := v_discount_amount;
            NEW.total_amount := GREATEST(0, ROUND(v_items_subtotal - v_discount_amount));
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

COMMIT;

NOTIFY pgrst, 'reload schema';
