-- Fix: audit trigger gagal (FK audit_logs_performed_by_fkey) setelah client
-- benar-benar login dengan sesi akun terminal.
--
-- fn_log_table_activity() untuk tabel selain transactions/cash_shifts jatuh ke
-- auth.uid(). Di model akun terminal bersama, auth.uid() adalah id di auth.users
-- (cashier-terminal / owner-terminal), bukan id di public.users, sehingga insert
-- ke audit_logs ditolak FK. Efeknya update status transaksi ke 'Done' gagal 409
-- karena trigger ledger meng-update customers (yang diaudit).
--
-- Perbaikan: auth.uid() hanya dipakai kalau id itu memang ada di public.users;
-- selain itu performed_by = NULL (identitas operator tetap tercatat di
-- transactions.processed_by / cash_shifts.cashier_id).

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_log_table_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
    v_user_id UUID;
BEGIN
    IF TG_TABLE_NAME = 'transactions' THEN
        v_user_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.processed_by ELSE NEW.processed_by END;
    ELSIF TG_TABLE_NAME = 'cash_shifts' THEN
        v_user_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.cashier_id ELSE NEW.cashier_id END;
    ELSE
        BEGIN
            v_user_id := current_setting('app.current_operator_id', true)::UUID;
        EXCEPTION WHEN OTHERS THEN
            v_user_id := NULL;
        END;
        IF v_user_id IS NULL THEN
            BEGIN
                v_user_id := auth.uid();
            EXCEPTION WHEN OTHERS THEN
                v_user_id := NULL;
            END;
        END IF;
    END IF;

    -- Hanya id yang ada di public.users yang boleh masuk performed_by (FK).
    IF v_user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.users WHERE id = v_user_id) THEN
        v_user_id := NULL;
    END IF;

    IF TG_OP = 'INSERT' THEN
        INSERT INTO audit_logs (table_name, record_id, action, new_value, performed_by)
        VALUES (TG_TABLE_NAME, NEW.id, 'INSERT', row_to_json(NEW)::JSONB, v_user_id);
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO audit_logs (table_name, record_id, action, old_value, new_value, performed_by)
        VALUES (TG_TABLE_NAME, NEW.id, 'UPDATE', row_to_json(OLD)::JSONB, row_to_json(NEW)::JSONB, v_user_id);
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO audit_logs (table_name, record_id, action, old_value, performed_by)
        VALUES (TG_TABLE_NAME, OLD.id, 'DELETE', row_to_json(OLD)::JSONB, v_user_id);
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$function$;

COMMIT;
