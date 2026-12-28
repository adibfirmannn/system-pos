import { describe, it, expect, vi } from 'vitest';

vi.mock('../lib/supabaseClient', () => ({ supabase: {} }));

import { buildServiceRow, buildServiceUpdate } from './syncEngine';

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

  it('nonaktifkan layanan cukup is_active', () => {
    expect(buildServiceUpdate({ id: 's1', is_active: false })).toEqual({ is_active: false });
  });
});
