import type { ServiceCategory, Treatment } from '../types';

/** Kategori aktif, urut berdasarkan `urutan` lalu nama. */
export function activeCategories(list: ServiceCategory[]): ServiceCategory[] {
  return list
    .filter((c) => c.is_active)
    .sort((a, b) => a.urutan - b.urutan || a.nama.localeCompare(b.nama, 'id'));
}

/** Pesan error nama kategori, atau null kalau valid. `excludeId` = kategori yang sedang diganti namanya. */
export function validateCategoryName(name: string, list: ServiceCategory[], excludeId?: string): string | null {
  const nama = name.trim();
  if (!nama) return 'Nama kategori wajib diisi.';
  if (nama.length > 100) return 'Nama kategori maksimal 100 karakter.';
  if (nama.toLowerCase() === 'produk ritel') return '"Produk Ritel" sudah dipakai untuk produk.';
  const dup = list.some((c) => c.is_active && c.id !== excludeId && c.nama.trim().toLowerCase() === nama.toLowerCase());
  return dup ? 'Kategori dengan nama itu sudah ada.' : null;
}

/** Jumlah layanan jasa aktif yang memakai kategori ini. */
export function countServicesInCategory(treatments: Treatment[], nama: string): number {
  return treatments.filter((t) => t.jenis !== 'Produk' && t.kategori === nama).length;
}

/** Urutan untuk kategori baru: paling akhir. */
export function nextCategoryOrder(list: ServiceCategory[]): number {
  return list.reduce((max, c) => Math.max(max, c.urutan), 0) + 1;
}
