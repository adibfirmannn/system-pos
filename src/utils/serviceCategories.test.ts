import { describe, it, expect } from 'vitest';
import { activeCategories, validateCategoryName, countServicesInCategory, nextCategoryOrder } from './serviceCategories';
import { buildCategoryRow, buildCategoryUpdate } from './syncEngine';
import type { ServiceCategory, Treatment } from '../types';

const list: ServiceCategory[] = [
  { id: 'a', nama: 'Hair Care', urutan: 2, is_active: true },
  { id: 'b', nama: 'Coloring', urutan: 1, is_active: true },
  { id: 'c', nama: 'Lama', urutan: 0, is_active: false },
];

describe('kategori layanan', () => {
  it('hanya kategori aktif, urut berdasarkan urutan', () => {
    expect(activeCategories(list).map((c) => c.nama)).toEqual(['Coloring', 'Hair Care']);
  });

  it('validasi nama: kosong, duplikat (tanpa beda huruf), Produk Ritel', () => {
    expect(validateCategoryName('  ', list)).toMatch(/wajib/);
    expect(validateCategoryName('hair care', list)).toMatch(/sudah ada/);
    expect(validateCategoryName('Produk ritel', list)).toMatch(/Produk Ritel/);
    expect(validateCategoryName('Shaving', list)).toBeNull();
  });

  it('ganti nama ke nama sendiri boleh, nama kategori terhapus boleh dipakai lagi', () => {
    expect(validateCategoryName('Hair Care', list, 'a')).toBeNull();
    expect(validateCategoryName('Lama', list)).toBeNull();
  });

  it('hitung layanan jasa per kategori (produk tidak dihitung)', () => {
    const t = [
      { id: '1', nama_layanan: 'Cukur', kategori: 'Hair Care', harga_jual: 1 },
      { id: '2', nama_layanan: 'Pomade', kategori: 'Hair Care', harga_jual: 1, jenis: 'Produk' },
    ] as Treatment[];
    expect(countServicesInCategory(t, 'Hair Care')).toBe(1);
  });

  it('urutan kategori baru di akhir', () => {
    expect(nextCategoryOrder(list)).toBe(3);
    expect(nextCategoryOrder([])).toBe(1);
  });

  it('payload sync: nama di-trim, update hanya kolom yang dikirim', () => {
    expect(buildCategoryRow({ id: 'x', nama: ' Shaving ', urutan: 2.4 })).toEqual({ id: 'x', nama: 'Shaving', urutan: 2, is_active: true });
    expect(buildCategoryUpdate({ id: 'x', is_active: false })).toEqual({ is_active: false });
    expect(buildCategoryUpdate({ id: 'x', nama: ' Baru ' })).toEqual({ nama: 'Baru' });
  });
});
