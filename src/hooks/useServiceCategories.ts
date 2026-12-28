import { useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ServiceCategory } from '../types';
import { safeAddToQueue } from '../utils/storageEngine';
import { buildCategoryRow, buildCategoryUpdate } from '../utils/syncEngine';
import { activeCategories, nextCategoryOrder } from '../utils/serviceCategories';

const QUERY_KEY = ['service-categories'];

type CategoryMutationType = 'CREATE_CATEGORY' | 'UPDATE_CATEGORY';

interface PostgrestLikeError {
  code?: string;
  message?: string;
}

/** Error yang pasti ditolak lagi kalau diantre: tampilkan ke user, jangan masuk antrean offline. */
function rejectionMessage(error: PostgrestLikeError): string | null {
  if (error.code === 'P0001') return error.message || 'Kategori masih dipakai layanan aktif.';
  if (error.code === '23505') return 'Kategori dengan nama itu sudah ada.';
  if (error.code === '42501') return 'Hanya Owner yang boleh mengubah kategori.';
  if (error.code === '23514') return 'Nama kategori tidak valid.';
  return null;
}

class CategoryRejectedError extends Error {}

/**
 * Kategori layanan jasa (tabel service_categories).
 * Baca lewat TanStack Query (cache ikut dipersist ke IndexedDB, jadi tetap ada saat offline).
 * Tulis: online langsung ke Supabase; offline atau gagal jaringan -> antrean mutasi
 * (CREATE_CATEGORY / UPDATE_CATEGORY) + ubah cache lokal supaya layar langsung berubah.
 */
export function useServiceCategories(
  isOnline: boolean,
  onRenamed: (oldName: string, newName: string) => void | Promise<void>,
  onQueued: () => void,
) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: QUERY_KEY,
    enabled: isOnline,
    staleTime: 60_000,
    queryFn: async (): Promise<ServiceCategory[]> => {
      const { supabase } = await import('../lib/supabaseClient');
      const { data, error } = await supabase
        .from('service_categories')
        .select('id, nama, urutan, is_active')
        .eq('is_active', true);
      if (error) throw error;
      return (data || []) as ServiceCategory[];
    },
  });

  // Ambil ulang setelah antrean offline terkirim
  useEffect(() => {
    const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    window.addEventListener('global-sync-complete', refresh);
    return () => window.removeEventListener('global-sync-complete', refresh);
  }, [queryClient]);

  const all = query.data;
  const categories = useMemo(() => activeCategories(all ?? []), [all]);

  const setLocal = useCallback(
    (updater: (prev: ServiceCategory[]) => ServiceCategory[]) =>
      queryClient.setQueryData<ServiceCategory[]>(QUERY_KEY, (prev = []) => updater(prev)),
    [queryClient],
  );

  /** Tulis online dulu; kalau offline/gagal jaringan, antrekan. Penolakan server dilempar sebagai Error. */
  const write = useCallback(
    async (type: CategoryMutationType, payload: Record<string, unknown>, applyLocal: () => void) => {
      if (isOnline) {
        try {
          const { supabase } = await import('../lib/supabaseClient');
          const { error } =
            type === 'CREATE_CATEGORY'
              ? await supabase.from('service_categories').insert([buildCategoryRow(payload)])
              : await supabase.from('service_categories').update(buildCategoryUpdate(payload)).eq('id', String(payload.id));
          if (!error) {
            applyLocal();
            await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
            return;
          }
          const msg = rejectionMessage(error);
          if (msg) throw new CategoryRejectedError(msg);
          console.error('Gagal simpan kategori ke Supabase, masuk antrean offline:', error.message);
        } catch (err) {
          if (err instanceof CategoryRejectedError) throw err;
          console.error('Gagal simpan kategori, masuk antrean offline:', err);
        }
      }
      await safeAddToQueue({ type, payload });
      applyLocal();
      onQueued();
    },
    [isOnline, queryClient, onQueued],
  );

  const create = useCallback(
    async (nama: string) => {
      const row: ServiceCategory = { id: crypto.randomUUID(), nama: nama.trim(), urutan: nextCategoryOrder(all ?? []), is_active: true };
      await write('CREATE_CATEGORY', { ...row }, () => setLocal((prev) => [...prev.filter((c) => c.id !== row.id), row]));
    },
    [all, write, setLocal],
  );

  const rename = useCallback(
    async (category: ServiceCategory, nama: string) => {
      const next = nama.trim();
      if (next === category.nama) return;
      await write('UPDATE_CATEGORY', { id: category.id, nama: next }, () =>
        setLocal((prev) => prev.map((c) => (c.id === category.id ? { ...c, nama: next } : c))),
      );
      await onRenamed(category.nama, next);
    },
    [write, setLocal, onRenamed],
  );

  const remove = useCallback(
    async (category: ServiceCategory) => {
      await write('UPDATE_CATEGORY', { id: category.id, is_active: false }, () =>
        setLocal((prev) => prev.filter((c) => c.id !== category.id)),
      );
    },
    [write, setLocal],
  );

  return { categories, isLoading: query.isLoading && isOnline, hasData: all !== undefined, create, rename, remove };
}
