/**
 * Kunci baris OFFLINE_MUTATION_QUEUE.
 *
 * Mutasi CREATE_* memakai id data (payload.id): nota yang masih di antrean dicari
 * lewat id-nya (updateQueuedTransactionCustomer), dan CREATE yang diantrekan ulang
 * menimpa dirinya sendiri, bukan menggandakan.
 *
 * Mutasi lain (UPDATE_*, CLOSE_*, ...) dapat kunci unik. Dulu semua mutasi memakai
 * payload.id, sehingga CLOSE_CASH_SHIFT menimpa CREATE_CASH_SHIFT dengan id shift yang
 * sama: shift tidak pernah terkirim dan nota di shift itu ditolak server (23503).
 */
export function queueRecordKey(mutation) {
  const id = mutation?.payload?.id;
  const type = String(mutation?.type || 'UNKNOWN');
  if (type.startsWith('CREATE_') && id) return id;
  return `${type}:${id || 'none'}:${crypto.randomUUID()}`;
}
