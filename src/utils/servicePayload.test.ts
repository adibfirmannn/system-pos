import { describe, it, expect, vi } from 'vitest';

vi.mock('../lib/supabaseClient', () => ({ supabase: {} }));

import { buildServiceRow, buildServiceUpdate, buildStockMovementRow } from './syncEngine';

describe('buildServiceRow', () => {
  it('ikut mengirim duration_minutes dari form', () => {
    const row = buildServiceRow({
      id: 's1',
      nama_layanan: 'Fade',
      kategori: 'Hair Care',
      harga_jual: 70000,
      duration_minutes: 45
    });
    expect(row.duration_minutes).toBe(45);
    expect(row.description).toBeNull();
    expect(row.is_active).toBe(true);
    expect(row.jenis).toBe('Jasa');
    expect(row.stok_minimum).toBe(0);
  });

  it('produk: jenis Produk, stok_minimum dibulatkan, stok tidak dikirim', () => {
    const row = buildServiceRow({ id: 'p1', jenis: 'Produk', stok_minimum: 2.6, stok: 99 });
    expect(row.jenis).toBe('Produk');
    expect(row.stok_minimum).toBe(3);
    expect('stok' in row).toBe(false);
  });

  it('durasi kosong atau nol jatuh ke 60 menit', () => {
    expect(buildServiceRow({ id: 's1', duration_minutes: 0 }).duration_minutes).toBe(60);
    expect(buildServiceRow({ id: 's1' }).duration_minutes).toBe(60);
  });
});

describe('buildServiceUpdate', () => {
  it('hanya kolom yang dikirim, id tidak ikut', () => {
    expect(buildServiceUpdate({ id: 's1', harga_jual: 80000, duration_minutes: 30 })).toEqual({
      harga_jual: 80000,
      duration_minutes: 30
    });
  });

  it('stok tidak bisa diubah lewat update layanan', () => {
    expect(buildServiceUpdate({ id: 'p1', stok: 50, stok_minimum: 5 })).toEqual({ stok_minimum: 5 });
  });

  it('nonaktifkan layanan cukup is_active', () => {
    expect(buildServiceUpdate({ id: 's1', is_active: false })).toEqual({ is_active: false });
  });
});

describe('buildStockMovementRow', () => {
  it('tambah stok dibulatkan, alasan default Restock', () => {
    expect(buildStockMovementRow({ id: 'm1', service_id: 'p1', change: 5.4 })).toEqual({
      id: 'm1', service_id: 'p1', change: 5, reason: 'Restock', note: null
    });
  });

  it('koreksi boleh minus', () => {
    expect(buildStockMovementRow({ id: 'm2', service_id: 'p1', change: -2, reason: 'Adjustment', note: 'rusak' }))
      .toEqual({ id: 'm2', service_id: 'p1', change: -2, reason: 'Adjustment', note: 'rusak' });
  });
});
