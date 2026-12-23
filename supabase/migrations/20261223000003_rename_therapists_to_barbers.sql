-- Rename istilah salon "terapis" menjadi "kapster" (barber) di database.
--   therapists                -> barbers
--   appointments.therapist_id -> appointments.barber_id
-- Policy RLS, FK, dan trigger otomatis ikut tabel yang di-rename; namanya
-- dirapikan agar konsisten. Fungsi cek bentrok janji temu ditulis ulang karena
-- isinya menyebut nama tabel/kolom lama.
-- Idempotent: aman dijalankan ulang.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.therapists') IS NOT NULL AND to_regclass('public.barbers') IS NULL THEN
    ALTER TABLE public.therapists RENAME TO barbers;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'appointments' AND column_name = 'therapist_id') THEN
    ALTER TABLE public.appointments RENAME COLUMN therapist_id TO barber_id;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'therapists_pkey') THEN
    ALTER TABLE public.barbers RENAME CONSTRAINT therapists_pkey TO barbers_pkey;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointments_therapist_id_fkey') THEN
    ALTER TABLE public.appointments RENAME CONSTRAINT appointments_therapist_id_fkey TO appointments_barber_id_fkey;
  END IF;

  IF to_regclass('public.idx_appointments_therapist_id') IS NOT NULL THEN
    ALTER INDEX public.idx_appointments_therapist_id RENAME TO idx_appointments_barber_id;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'barbers' AND policyname = 'Owner can manage therapists') THEN
    ALTER POLICY "Owner can manage therapists" ON public.barbers RENAME TO "Owner can manage barbers";
  END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'barbers' AND policyname = 'Kasir can read therapists') THEN
    ALTER POLICY "Kasir can read therapists" ON public.barbers RENAME TO "Kasir can read barbers";
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_prevent_appointment_overlap()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
DECLARE
    v_service_duration INT;
    v_overlap_exists BOOLEAN;
    v_barber_name VARCHAR(150);
BEGIN
    SELECT duration_minutes INTO v_service_duration
    FROM services
    WHERE id = NEW.service_id;

    IF v_service_duration IS NULL THEN
        v_service_duration := 60;
    END IF;

    SELECT nama INTO v_barber_name
    FROM barbers
    WHERE id = NEW.barber_id;

    SELECT EXISTS (
        SELECT 1
        FROM appointments a
        JOIN services s ON a.service_id = s.id
        WHERE a.barber_id = NEW.barber_id
          AND a.id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
          AND a.status <> 'Cancelled'
          AND NEW.status <> 'Cancelled'
          AND NEW.appointment_ts < a.appointment_ts + (s.duration_minutes * INTERVAL '1 minute')
          AND a.appointment_ts < NEW.appointment_ts + (v_service_duration * INTERVAL '1 minute')
    ) INTO v_overlap_exists;

    IF v_overlap_exists THEN
        RAISE EXCEPTION 'Kapster % sudah punya janji temu aktif di jam tersebut.', COALESCE(v_barber_name, NEW.barber_id::text);
    END IF;

    RETURN NEW;
END;
$function$;

COMMIT;

NOTIFY pgrst, 'reload schema';
