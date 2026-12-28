import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/supabaseClient', () => ({ supabase: {} }));

import { buildCustomerRow, buildCustomerUpdate } from './syncEngine';

const C = {
  id: '22222222-2222-4222-8222-222222222222', name: 'Budi', phone: '081234567890', tier: 'Gold',
  notes: 'Suka tipis', totalVisits: 3, totalOmset: 180000.4, email: 'x@y.z', customer_type: 'STANDARD'
};

describe('payload pelanggan untuk replay antrean (syncEngine dan sw.js)', () => {
  it('pelanggan baru: hanya kolom yang ada di tabel customers (tanpa email/customer_type)', () => {
    expect(buildCustomerRow(C)).toEqual({
      id: C.id, nama_lengkap: 'Budi', nomor_telepon: '081234567890', discount_id: null,
      catatan_khusus: 'Suka tipis', membership_tier: 'Gold', total_omset: 180000, total_kunjungan: 3
    });
  });

  it('edit pelanggan: hanya isian form, angka kunjungan/omzet server tidak ditimpa', () => {
    expect(buildCustomerUpdate(C)).toEqual({
      nama_lengkap: 'Budi', nomor_telepon: '081234567890', catatan_khusus: 'Suka tipis', membership_tier: 'Gold'
    });
  });

  it('nomor telepon kosong dikirim null (aturan chk_clean_phone)', () => {
    expect(buildCustomerUpdate({ ...C, phone: '' }).nomor_telepon).toBeNull();
  });
});
