/**
 * Gabungkan daftar pelanggan dari server dengan cache lokal tablet.
 *
 * Pelanggan yang ada di cache tapi tidak ada di server hanya dipertahankan
 * kalau CREATE_CUSTOMER-nya masih menunggu di antrean offline (kunci antrean
 * CREATE_* = id entitas, lihat utils/queueKey.js). Sisanya berarti sudah
 * dihapus di server (dari tablet ini atau perangkat lain) dan harus dibuang;
 * kalau tidak, pelanggan itu muncul selamanya dan nota yang memakainya
 * ditolak server (23503).
 */
export function mergeCustomerCache<T extends { id: string }>(
  serverCustomers: T[],
  localCustomers: T[],
  queueKeys: Iterable<unknown>
): T[] {
  const pending = new Set(Array.from(queueKeys, (key) => String(key)));
  const serverIds = new Set(serverCustomers.map((c) => c.id));
  const pendingLocalOnly = localCustomers.filter(
    (c) => !serverIds.has(c.id) && pending.has(c.id)
  );
  return [...serverCustomers, ...pendingLocalOnly];
}
