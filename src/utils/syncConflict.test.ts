import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/supabaseClient', () => ({ supabase: {} }));

import { isDuplicateConflict, isShiftCloseApplied } from './syncEngine';

const body = (code: string) => JSON.stringify({ code, message: 'x' });

describe('respons 409 saat replay antrean', () => {
  it('23505 (data sudah ada) boleh dihapus dari antrean', () => {
    expect(isDuplicateConflict(409, body('23505'))).toBe(true);
  });

  it('23503 (data induk belum ada, mis. shift) bukan duplikat, jangan dibuang', () => {
    expect(isDuplicateConflict(409, body('23503'))).toBe(false);
  });

  it('409 tanpa kode yang bisa dibaca dianggap bukan duplikat', () => {
    expect(isDuplicateConflict(409, 'Conflict')).toBe(false);
  });

  it('status selain 409 bukan konflik duplikat', () => {
    expect(isDuplicateConflict(400, body('23505'))).toBe(false);
  });
});

describe('replay tutup shift', () => {
  it('berhasil hanya kalau ada baris shift yang berubah', () => {
    expect(isShiftCloseApplied([{ id: 'x', status: 'Closed' }])).toBe(true);
  });

  it('0 baris berubah (shift belum ada di server) dianggap gagal, bukan sukses', () => {
    expect(isShiftCloseApplied([])).toBe(false);
    expect(isShiftCloseApplied(null)).toBe(false);
  });
});
