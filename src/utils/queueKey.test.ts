import { describe, expect, it } from 'vitest';
import { queueRecordKey } from './queueKey';

const SHIFT_ID = 'b404bf7d-ba74-42ff-b87c-1fa656a32be5';

describe('kunci baris antrean offline', () => {
  it('buka dan tutup shift yang sama tersimpan sebagai dua baris', () => {
    const open = queueRecordKey({ type: 'CREATE_CASH_SHIFT', payload: { id: SHIFT_ID } });
    const close = queueRecordKey({ type: 'CLOSE_CASH_SHIFT', payload: { id: SHIFT_ID } });
    expect(open).not.toBe(close);
  });

  it('mutasi CREATE tetap memakai id data, supaya nota antrean bisa dicari dari id-nya', () => {
    expect(queueRecordKey({ type: 'CREATE_TRANSACTION', payload: { id: SHIFT_ID } })).toBe(SHIFT_ID);
  });

  it('dua perubahan pada data yang sama tidak saling menimpa', () => {
    const a = queueRecordKey({ type: 'UPDATE_CUSTOMER', payload: { id: SHIFT_ID } });
    const b = queueRecordKey({ type: 'UPDATE_CUSTOMER', payload: { id: SHIFT_ID } });
    expect(a).not.toBe(b);
  });

  it('mutasi tanpa id data tetap dapat kunci', () => {
    expect(queueRecordKey({ type: 'ADD_CUSTOMER_VISIT', payload: {} })).toMatch(/^ADD_CUSTOMER_VISIT:/);
  });
});
