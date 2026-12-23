import { useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { WalkinQueueEntry } from '../types';
import { safeAddToQueue } from '../utils/storageEngine';
import { jakartaYmd } from '../utils/commissionReport';
import { mergeQueueRows, nextQueueNo, pickNextForBarber, pruneLocalRows } from '../utils/walkinQueue';

type QueueMutationType = 'CREATE_QUEUE_ENTRY' | 'UPDATE_QUEUE_ENTRY';

export interface NewQueueEntryInput {
  customer_name: string | null;
  service_id: string | null;
  preferred_barber_id: string | null;
}

/**
 * Antrean walk-in hari ini (G-02).
 * Baca: data server (TanStack Query) digabung dengan perubahan lokal yang
 * disimpan di cache query (ikut dipersist ke IndexedDB), jadi tetap tampil
 * saat offline. Tulis: selalu lewat antrean mutasi, lalu onQueued() memicu sync.
 */
export function useWalkinQueue(isOnline: boolean, onQueued: () => void) {
  const queryClient = useQueryClient();
  const today = jakartaYmd();
  const serverKey = useMemo(() => ['walkin-queue', today], [today]);
  const localKey = useMemo(() => ['walkin-queue-local', today], [today]);

  const serverQuery = useQuery({
    queryKey: serverKey,
    enabled: isOnline,
    staleTime: 15_000,
    refetchInterval: isOnline ? 30_000 : false,
    queryFn: async (): Promise<WalkinQueueEntry[]> => {
      const { supabase } = await import('../lib/supabaseClient');
      const { data, error } = await supabase
        .from('walkin_queue')
        .select('*')
        .eq('queue_date', today)
        .order('queue_no', { ascending: true });
      if (error) throw error;
      return (data || []) as WalkinQueueEntry[];
    },
  });

  const localQuery = useQuery({
    queryKey: localKey,
    staleTime: Infinity,
    queryFn: (): WalkinQueueEntry[] => queryClient.getQueryData<WalkinQueueEntry[]>(localKey) ?? [],
  });

  const serverRows = serverQuery.data;
  const localRows = localQuery.data ?? [];

  // Buang perubahan lokal yang sudah tercermin di server
  useEffect(() => {
    if (!serverRows) return;
    const current = queryClient.getQueryData<WalkinQueueEntry[]>(localKey) ?? [];
    const pruned = pruneLocalRows(serverRows, current);
    if (pruned.length !== current.length) queryClient.setQueryData(localKey, pruned);
  }, [serverRows, localKey, queryClient]);

  // Ambil ulang setelah antrean mutasi selesai dikirim (syncEngine atau service worker)
  useEffect(() => {
    const refresh = () => queryClient.invalidateQueries({ queryKey: ['walkin-queue'] });
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'BACKGROUND_SYNC_TRIGGER' && event.data?.status === 'success') refresh();
    };
    window.addEventListener('global-sync-complete', refresh);
    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    return () => {
      window.removeEventListener('global-sync-complete', refresh);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [queryClient]);

  const rows = useMemo(() => mergeQueueRows(serverRows ?? [], localRows), [serverRows, localRows]);

  const write = useCallback(async (type: QueueMutationType, row: WalkinQueueEntry) => {
    queryClient.setQueryData<WalkinQueueEntry[]>(localKey, (prev = []) => [
      ...prev.filter((r) => r.id !== row.id),
      row,
    ]);
    // safeAddToQueue mengubah payload (updated_at), jadi kirim salinan
    await safeAddToQueue({ type, payload: { ...row } });
    window.dispatchEvent(new CustomEvent('pos-queue-updated'));
    onQueued();
  }, [queryClient, localKey, onQueued]);

  const addEntry = useCallback(async (input: NewQueueEntryInput) => {
    const now = new Date().toISOString();
    const entry: WalkinQueueEntry = {
      id: crypto.randomUUID(),
      queue_date: today,
      queue_no: nextQueueNo(rows, today),
      customer_name: input.customer_name?.trim() || null,
      service_id: input.service_id,
      preferred_barber_id: input.preferred_barber_id,
      barber_id: null,
      status: 'Waiting',
      transaction_id: null,
      created_at: now,
      called_at: null,
      finished_at: null,
      updated_at: now,
    };
    await write('CREATE_QUEUE_ENTRY', entry);
    return entry;
  }, [rows, today, write]);

  const update = useCallback(async (entry: WalkinQueueEntry, changes: Partial<WalkinQueueEntry>) => {
    const next = { ...entry, ...changes, updated_at: new Date().toISOString() };
    await write('UPDATE_QUEUE_ENTRY', next);
    return next;
  }, [write]);

  /** Panggil tamu berikutnya ke kursi kapster ini. null kalau tidak ada yang cocok. */
  const callNext = useCallback(async (barberId: string) => {
    const next = pickNextForBarber(rows, barberId);
    if (!next) return null;
    return update(next, { status: 'Serving', barber_id: barberId, called_at: new Date().toISOString() });
  }, [rows, update]);

  const cancelEntry = useCallback(
    (entry: WalkinQueueEntry) => update(entry, { status: 'Cancelled', finished_at: new Date().toISOString() }),
    [update],
  );

  /** Tutup antrean setelah dibayar di kasir. */
  const completeEntry = useCallback(async (entryId: string, transactionId: string) => {
    const entry = rows.find((r) => r.id === entryId);
    if (!entry) return null;
    return update(entry, { status: 'Done', transaction_id: transactionId, finished_at: new Date().toISOString() });
  }, [rows, update]);

  return {
    rows,
    isLoading: isOnline && serverQuery.isLoading && localRows.length === 0,
    error: serverQuery.error,
    addEntry,
    callNext,
    cancelEntry,
    completeEntry,
  };
}
