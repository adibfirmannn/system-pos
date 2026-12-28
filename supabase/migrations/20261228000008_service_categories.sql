-- Kategori layanan (jasa) bisa dikelola Owner: tambah, ganti nama, urutkan, hapus.
-- services.kategori tetap teks (nama kategori). Ganti nama kategori ikut mengganti
-- services.kategori lewat trigger. Hapus = is_active false, ditolak kalau masih dipakai
-- layanan jasa yang aktif. Produk ritel memakai kategori tetap "Produk Ritel" (tidak di tabel ini).
BEGIN;

CREATE TABLE IF NOT EXISTS public.service_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nama varchar(100) NOT NULL CHECK (length(btrim(nama)) > 0),
  urutan integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Nama unik (tanpa beda huruf besar/kecil) di antara kategori aktif
CREATE UNIQUE INDEX IF NOT EXISTS service_categories_nama_aktif_key
  ON public.service_categories (lower(nama)) WHERE is_active;

ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read service categories" ON public.service_categories;
CREATE POLICY "Read service categories" ON public.service_categories
  FOR SELECT TO authenticated
  USING ((get_current_user_role())::text IN ('Owner/Manager', 'Kasir/Front Desk'));

DROP POLICY IF EXISTS "Owner inserts service categories" ON public.service_categories;
CREATE POLICY "Owner inserts service categories" ON public.service_categories
  FOR INSERT TO authenticated
  WITH CHECK ((get_current_user_role())::text = 'Owner/Manager');

DROP POLICY IF EXISTS "Owner updates service categories" ON public.service_categories;
CREATE POLICY "Owner updates service categories" ON public.service_categories
  FOR UPDATE TO authenticated
  USING ((get_current_user_role())::text = 'Owner/Manager')
  WITH CHECK ((get_current_user_role())::text = 'Owner/Manager');

-- Ganti nama: ikut ganti services.kategori. Hapus: tolak kalau masih dipakai layanan jasa aktif.
-- SECURITY DEFINER karena mengubah baris services di luar kolom yang diizinkan RLS.
CREATE OR REPLACE FUNCTION public.fn_service_category_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  used_count integer;
BEGIN
  NEW.nama := btrim(NEW.nama);
  NEW.updated_at := now();

  IF OLD.is_active AND NOT NEW.is_active THEN
    SELECT count(*) INTO used_count
    FROM services
    WHERE kategori = OLD.nama AND is_active AND jenis = 'Jasa';
    IF used_count > 0 THEN
      RAISE EXCEPTION 'Kategori "%" masih dipakai % layanan aktif. Pindahkan layanannya dulu.', OLD.nama, used_count
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF NEW.nama IS DISTINCT FROM OLD.nama THEN
    UPDATE services SET kategori = NEW.nama WHERE kategori = OLD.nama AND jenis = 'Jasa';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_service_category_guard ON public.service_categories;
CREATE TRIGGER trg_service_category_guard
  BEFORE UPDATE ON public.service_categories
  FOR EACH ROW EXECUTE FUNCTION public.fn_service_category_guard();

-- Isi awal: kategori yang dipakai layanan jasa aktif (minimal "Hair Care")
INSERT INTO public.service_categories (nama, urutan)
SELECT k.nama, (row_number() OVER (ORDER BY k.nama))::integer
FROM (
  SELECT DISTINCT btrim(kategori) AS nama FROM public.services WHERE is_active AND jenis = 'Jasa'
  UNION
  SELECT 'Hair Care'
) k
WHERE NOT EXISTS (
  SELECT 1 FROM public.service_categories c WHERE c.is_active AND lower(c.nama) = lower(k.nama)
);

GRANT SELECT, INSERT, UPDATE ON public.service_categories TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
