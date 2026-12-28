import { describe, it, expect, vi } from 'vitest';

vi.mock('../lib/supabaseClient', () => ({ supabase: {} }));

import { isValidPin, toVoidResultCode, VOID_RESULT_MESSAGE } from './voidTransaction';

describe('voidTransaction', () => {
  it('isValidPin hanya terima 6 digit angka', () => {
    expect(isValidPin('123456')).toBe(true);
    expect(isValidPin('12345')).toBe(false);
    expect(isValidPin('1234567')).toBe(false);
    expect(isValidPin('12a456')).toBe(false);
    expect(isValidPin('')).toBe(false);
  });

  it('toVoidResultCode mengenali hasil RPC dan menolak nilai lain', () => {
    expect(toVoidResultCode('ok')).toBe('ok');
    expect(toVoidResultCode('locked')).toBe('locked');
    expect(toVoidResultCode('apa')).toBeNull();
    expect(toVoidResultCode(null)).toBeNull();
    expect(VOID_RESULT_MESSAGE.wrong_pin).toBe('PIN Owner salah.');
  });
});
