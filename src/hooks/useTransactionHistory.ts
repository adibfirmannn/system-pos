import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Treatment } from '../types';
import { getStorageAdapter, getSessionCredentials, decryptData } from '../utils/storageEngine';
import {
  HistoryEntry,
  HistoryFilter,
  QueuedTransactionPayload,
  ServerTransactionRow,
  fromQueuedPayload,
  fromServerRow,
  isInRange,
  mergeHistory,
  rangeBounds,
} from '../utils/transactionHistory';

interface QueueRecord {
  type: string;
  payload: { iv: string; data: string };
  metadata?: { shift_id?: string | null } | null;
}

const SELECT_COLUMNS =
  'id, created_at, status, total_amount, discount_amount, payment_method, customer_name, customer_phone, void_reason, cash_shifts(operator_name), transaction_items(service_id, quantity, price_at_sale, barber_id, services(nama_layanan))';

/** Batas baris untuk filter rentang tanggal (jaga-jaga, satu barbershop jarang lebih dari ini sebulan). */
const RANGE_ROW_LIMIT = 1000;

function filterKey(filter: HistoryFilter): string {
  return filter.kind === 'shift' ? `shift:${filter.shiftId ?? ''}` : `range:${filter.from}:${filter.to}`;
}

function isFilterReady(filter: HistoryFilter): boolean {
  return filter.kind === 'shift' ? Boolean(filter.shiftId) : Boolean(filter.from && filter.to);
}

/** Nota CREATE_TRANSACTION di antrean offline yang cocok dengan filter (didekripsi, tidak disimpan ke cache). */
async function loadPending(filter: HistoryFilter): Promise<QueuedTransactionPayload[]> {
  const db = await getStorageAdapter();
  const items: QueueRecord[] = await db.getAll('OFFLINE_MUTATION_QUEUE').catch(() => []);
  const credentials = await getSessionCredentials();
  const token = credentials ? credentials.token : '';
  const result: QueuedTransactionPayload[] = [];
  for (const item of items) {
    if (item.type !== 'CREATE_TRANSACTION') continue;
    // metadata.shift_id ada sejak checkout menyimpan shift; nota lama tanpa metadata dicek dari payload.
    if (filter.kind === 'shift' && item.metadata?.shift_id && item.metadata.shift_id !== filter.shiftId) continue;
    try {
      const decrypted = await decryptData(item.payload, token);
      const p = decrypted?.payload as (QueuedTransactionPayload & { shift_id?: string | null }) | undefined;
      if (!p) continue;
      const match = filter.kind === 'shift'
        ? p.shift_id === filter.shiftId
        : Boolean(p.created_at) && isInRange(p.created_at, filter.from, filter.to);
      if (match) result.push(p);
    } catch (err) {
      console.warn('[useTransactionHistory] Gagal membaca nota di antrean:', err);
    }
  }
  return result;
}

/**
 * Riwayat nota untuk Terminal POS: shift aktif atau rentang tanggal.
 * Server (TanStack Query, tersimpan di cache sehingga tetap terbaca offline) + antrean offline.
 */
export function useTransactionHistory(filter: HistoryFilter, isOnline: boolean, enabled: boolean, treatments: Treatment[]) {
  const key = filterKey(filter);
  const ready = isFilterReady(filter);

  const serverQuery = useQuery({
    queryKey: ['pos-history', key],
    enabled: enabled && isOnline && ready,
    // Selalu ambil ulang saat Riwayat dibuka. staleTime global 5 menit membuat nota
    // yang baru checkout tidak muncul di filter yang sudah pernah dibuka (mis. "Hari ini").
    // Cache tetap tampil dulu dan tetap dipakai saat offline.
    staleTime: 0,
    queryFn: async (): Promise<ServerTransactionRow[]> => {
      const { supabase } = await import('../lib/supabaseClient');
      let query = supabase
        .from('transactions')
        .select(SELECT_COLUMNS)
        .in('status', ['Done', 'Voided'])
        .order('created_at', { ascending: false });
      if (filter.kind === 'shift') {
        query = query.eq('shift_id', filter.shiftId);
      } else {
        const { startIso, endIso } = rangeBounds(filter.from, filter.to);
        query = query.gte('created_at', startIso).lt('created_at', endIso).limit(RANGE_ROW_LIMIT);
      }
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as unknown as ServerTransactionRow[];
    },
  });

  const [pending, setPending] = useState<QueuedTransactionPayload[]>([]);
  useEffect(() => {
    if (!enabled || !ready) {
      setPending([]);
      return;
    }
    let cancelled = false;
    const load = () => {
      loadPending(filter).then((rows) => { if (!cancelled) setPending(rows); });
    };
    const refreshAll = () => {
      load();
      serverQuery.refetch();
    };
    load();
    window.addEventListener('pos-queue-updated', load);
    window.addEventListener('global-sync-complete', refreshAll);
    return () => {
      cancelled = true;
      window.removeEventListener('pos-queue-updated', load);
      window.removeEventListener('global-sync-complete', refreshAll);
    };
    // `key` mewakili isi filter; serverQuery.refetch stabil. Sengaja tidak masuk dependency.
  }, [enabled, ready, key]);

  const entries: HistoryEntry[] = useMemo(
    () => mergeHistory(
      (serverQuery.data || []).map((r) => fromServerRow(r, treatments)),
      pending.map((p) => fromQueuedPayload(p, treatments)),
    ),
    [serverQuery.data, pending, treatments],
  );

  return {
    entries,
    isLoading: serverQuery.isLoading && serverQuery.fetchStatus !== 'idle',
    isError: serverQuery.isError,
    /** true kalau offline dan filter ini belum pernah dimuat dari server (tidak ada cache). */
    noCache: !isOnline && serverQuery.data === undefined,
    reachedLimit: filter.kind === 'range' && (serverQuery.data?.length ?? 0) >= RANGE_ROW_LIMIT,
    refetch: () => serverQuery.refetch(),
  };
}
