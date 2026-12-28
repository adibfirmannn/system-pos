/** Hasil RPC void_transaction (lihat migration 20261228000006_void_owner_pin.sql). */
export type VoidResultCode = 'ok' | 'wrong_pin' | 'locked' | 'no_pin';

export const VOID_RESULT_MESSAGE: Record<VoidResultCode, string> = {
  ok: 'Nota berhasil dibatalkan.',
  wrong_pin: 'PIN Owner salah.',
  locked: 'PIN salah 5 kali. Coba lagi 15 menit lagi.',
  no_pin: 'PIN Owner belum diatur. Minta Owner mengatur PIN di menu Pengaturan.',
};

export const PIN_PATTERN = /^[0-9]{6}$/;

export function isValidPin(pin: string): boolean {
  return PIN_PATTERN.test(pin);
}

/** Ubah hasil RPC ke kode yang dikenal; nilai lain dianggap gagal. */
export function toVoidResultCode(value: unknown): VoidResultCode | null {
  return value === 'ok' || value === 'wrong_pin' || value === 'locked' || value === 'no_pin' ? value : null;
}

/**
 * Batalkan nota lewat RPC. Wajib online: PIN dicek di server, jadi tidak ada jalur antrean offline
 * (PIN tidak boleh disimpan di tablet).
 */
export async function voidTransactionWithPin(transactionId: string, reason: string, pin: string): Promise<{ ok: boolean; message: string }> {
  const { supabase } = await import('../lib/supabaseClient');
  const { data, error } = await supabase.rpc('void_transaction', {
    p_transaction_id: transactionId,
    p_reason: reason.trim(),
    p_pin: pin,
  });
  if (error) return { ok: false, message: error.message || 'Gagal membatalkan nota.' };
  const code = toVoidResultCode(data);
  if (!code) return { ok: false, message: 'Gagal membatalkan nota.' };
  return { ok: code === 'ok', message: VOID_RESULT_MESSAGE[code] };
}
