import { describe, it, expect } from 'vitest';
import type { Barber, WalkinQueueEntry } from '../types';
import {
  mergeQueueRows,
  pruneLocalRows,
  nextQueueNo,
  pickNextForBarber,
  chairStates,
  waitMinutes,
  formatQueueNo,
} from './walkinQueue';

const row = (over: Partial<WalkinQueueEntry>): WalkinQueueEntry => ({
  id: 'q1',
  queue_date: '2026-12-23',
  queue_no: 1,
  customer_name: null,
  service_id: null,
  preferred_barber_id: null,
  barber_id: null,
  status: 'Waiting',
  transaction_id: null,
  created_at: '2026-12-23T03:00:00.000Z',
  called_at: null,
  finished_at: null,
  updated_at: '2026-12-23T03:00:00.000Z',
  ...over,
});

const andi: Barber = { id: 'andi', nama: 'Andi', is_active: true };
const budi: Barber = { id: 'budi', nama: 'Budi', is_active: true, is_on_break: true };

describe('mergeQueueRows', () => {
  it('memakai versi lokal yang lebih baru dan menambah baris yang belum ada di server', () => {
    const server = [row({ id: 'a', queue_no: 1 })];
    const local = [
      row({ id: 'a', queue_no: 1, status: 'Serving', updated_at: '2026-12-23T03:05:00.000Z' }),
      row({ id: 'b', queue_no: 2 }),
    ];
    const merged = mergeQueueRows(server, local);
    expect(merged.map((r) => [r.id, r.status])).toEqual([['a', 'Serving'], ['b', 'Waiting']]);
  });

  it('memakai versi server kalau server sudah sama atau lebih baru', () => {
    const server = [row({ id: 'a', status: 'Done', updated_at: '2026-12-23T03:10:00.000Z' })];
    const local = [row({ id: 'a', status: 'Serving', updated_at: '2026-12-23T03:05:00.000Z' })];
    expect(mergeQueueRows(server, local)[0].status).toBe('Done');
    expect(pruneLocalRows(server, local)).toEqual([]);
  });
});

describe('nextQueueNo', () => {
  it('mulai dari 1 tiap hari dan lanjut dari nomor terbesar', () => {
    const rows = [row({ queue_no: 1 }), row({ id: 'x', queue_no: 4 }), row({ id: 'y', queue_date: '2026-12-22', queue_no: 9 })];
    expect(nextQueueNo(rows, '2026-12-23')).toBe(5);
    expect(nextQueueNo(rows, '2026-12-24')).toBe(1);
  });
});

describe('pickNextForBarber', () => {
  it('mengambil nomor paling awal yang memilih kapster ini atau siapa saja', () => {
    const rows = [
      row({ id: 'q1', queue_no: 1, preferred_barber_id: 'budi' }),
      row({ id: 'q2', queue_no: 2, preferred_barber_id: null }),
      row({ id: 'q3', queue_no: 3, preferred_barber_id: 'andi' }),
    ];
    expect(pickNextForBarber(rows, 'andi')?.id).toBe('q2');
    expect(pickNextForBarber(rows, 'budi')?.id).toBe('q1');
  });

  it('mengabaikan antrean yang bukan Waiting', () => {
    const rows = [row({ id: 'q1', status: 'Cancelled' })];
    expect(pickNextForBarber(rows, 'andi')).toBeNull();
  });
});

describe('chairStates', () => {
  it('Sedang Cukur dari antrean Serving, Istirahat dari is_on_break, sisanya Tersedia', () => {
    const rows = [row({ id: 'q1', status: 'Serving', barber_id: 'budi' })];
    const states = chairStates([andi, budi], rows);
    expect(states.map((s) => s.status)).toEqual(['available', 'serving']);
    expect(chairStates([andi, budi], [])[1].status).toBe('break');
  });
});

describe('format & waktu tunggu', () => {
  it('format nomor dan menit tunggu', () => {
    expect(formatQueueNo(7)).toBe('A007');
    expect(waitMinutes(row({}), new Date('2026-12-23T03:12:30.000Z'))).toBe(12);
  });
});
