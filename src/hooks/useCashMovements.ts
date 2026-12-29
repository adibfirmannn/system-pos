import { useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { safeAddToQueue } from '../utils/storageEngine';
import { buildCashMovementRow } from '../utils/syncEngine';
import {
  mergeShiftCashMovements,
  validateCashMovementInput,
  type CashMovement,
  type CashMovementMethod,
  type CashMovementQueueItem,
  type CashMovementType,
} from '../utils/cashMovements';

export interface CashMovementInput {
  tipe: CashMovementType;
  amount: number;
  metode: CashMovementMethod;
  barber_id?: string | null;
  keterangan?: string | null;
  /** Nota asal tip (tip saat checkout) */
  transaction_id?: string | null;
}

class CashMovementRejectedError extends Error {}

/** Error yang pasti ditolak lagi kalau diantre. 23503 (shift belum sampai server) sengaja tetap diantre. */
function rejectionMessage(code?: string): string | null {
  if (code === '42501') return 'Akun ini tidak boleh mencatat kas.';
  if (code === '23514') return 'Data tip/kas keluar tidak valid.';
  return null;
}

/**
 * Tip kapster dan kas keluar shift aktif (tabel cash_movements).
 * Baca lewat TanStack Query (cache dipersist, tetap ada saat offline) lalu digabung dengan
 * antrean offline. Tulis: online langsung ke Supabase; offline/gagal jaringan -> CREATE_CASH_MOVEMENT.
 */
export function useCashMovements(
  isOnline: boolean,
  shift: { id?: string; operator_name?: string } | null | undefined,
  offlineQueue: CashMovementQueueItem[],
  onQueued: () => void,
) {
  const queryClient = useQueryClient();
  const shiftId = shift?.id;
  const queryKey = useMemo(() => ['cash-movements', shiftId], [shiftId]);

  const query = useQuery({
    queryKey,
    enabled: isOnline && !!shiftId,
    staleTime: 30_000,
    queryFn: async (): Promise<CashMovement[]> => {
      const { supabase } = await import('../lib/supabaseClient');
      const { data, error } = await supabase
        .from('cash_movements')
        .select('id, shift_id, tipe, amount, metode, barber_id, keterangan, created_at')
        .eq('shift_id', shiftId as string)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data || []).map((m) => ({ ...m, amount: Number(m.amount) || 0 })) as CashMovement[];
    },
  });

  // Ambil ulang setelah antrean offline terkirim
  useEffect(() => {
    const refresh = () => queryClient.invalidateQueries({ queryKey: ['cash-movements'] });
    window.addEventListener('global-sync-complete', refresh);
    return () => window.removeEventListener('global-sync-complete', refresh);
  }, [queryClient]);

  const movements = useMemo(
    () => mergeShiftCashMovements(query.data, offlineQueue, shiftId),
    [query.data, offlineQueue, shiftId],
  );

  /** Simpan tip / kas keluar. Melempar Error berisi pesan untuk kasir kalau input/izin salah. */
  const addMovement = useCallback(
    async (input: CashMovementInput) => {
      if (!shiftId) throw new CashMovementRejectedError('Buka shift dulu.');
      const invalid = validateCashMovementInput(input);
      if (invalid) throw new CashMovementRejectedError(invalid);

      const payload = buildCashMovementRow({
        ...input,
        id: crypto.randomUUID(),
        shift_id: shiftId,
        operator_name: shift?.operator_name || null,
      });

      if (isOnline) {
        try {
          const { supabase } = await import('../lib/supabaseClient');
          const { error } = await supabase.from('cash_movements').insert([payload]);
          if (!error) {
            await queryClient.invalidateQueries({ queryKey });
            return;
          }
          const msg = rejectionMessage(error.code);
          if (msg) throw new CashMovementRejectedError(msg);
          console.error('Gagal simpan tip/kas keluar ke Supabase, masuk antrean offline:', error.message);
        } catch (err) {
          if (err instanceof CashMovementRejectedError) throw err;
          console.error('Gagal simpan tip/kas keluar, masuk antrean offline:', err);
        }
      }

      await safeAddToQueue({ type: 'CREATE_CASH_MOVEMENT', payload });
      onQueued();
    },
    [shiftId, shift?.operator_name, isOnline, queryClient, queryKey, onQueued],
  );

  return { movements, addMovement };
}
