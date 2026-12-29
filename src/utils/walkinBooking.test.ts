import { describe, it, expect } from 'vitest';
import type { Appointment, Barber, WalkinQueueEntry } from '../types';
import {
  appointmentTsFromSlot,
  bookingDateKey,
  bookingDateLabel,
  nextBookingForBarber,
  activeBookingForBarber,
  bookingBlocksWalkin,
  chairStates,
  minutesUntilBooking,
} from './walkinQueue';

// 28 Des 2026 13:30 WIB
const NOW = new Date('2026-12-28T13:30:00+07:00');

const app = (over: Partial<Appointment>): Appointment => ({
  id: 'b1',
  customer_id: 'c1',
  patientName: 'Hadi',
  barber_id: 'andi',
  barberName: 'Andi',
  service_id: 's1',
  label: "Man's Haircut",
  startTime: '14:00',
  endTime: '15:00',
  status: 'Scheduled',
  appointment_ts: '2026-12-28T14:00:00+07:00',
  ...over,
});

const andi: Barber = { id: 'andi', nama: 'Andi', is_active: true };
const budi: Barber = { id: 'budi', nama: 'Budi', is_active: true };

describe('appointmentTsFromSlot', () => {
  it('memakai tanggal Jakarta dan offset +07:00', () => {
    // 23.30 UTC tanggal 27 = 06.30 WIB tanggal 28
    expect(appointmentTsFromSlot('14:00', new Date('2026-12-27T23:30:00Z'))).toBe('2026-12-28T14:00:00+07:00');
  });

  it('memakai tanggal booking yang dipilih', () => {
    expect(appointmentTsFromSlot('10:00', NOW, '2026-12-30')).toBe('2026-12-30T10:00:00+07:00');
  });
});

describe('bookingDateKey', () => {
  it('tanggal Jakarta dari appointment_ts', () => {
    // 20.00 UTC tanggal 28 = 03.00 WIB tanggal 29
    expect(bookingDateKey(app({ appointment_ts: '2026-12-28T20:00:00Z' }))).toBe('2026-12-29');
    expect(bookingDateKey(app({ appointment_ts: '2026-12-28T14:00:00+07:00' }))).toBe('2026-12-28');
  });

  it('null kalau appointment_ts kosong atau rusak', () => {
    expect(bookingDateKey(app({ appointment_ts: undefined }))).toBeNull();
    expect(bookingDateKey(app({ appointment_ts: 'bukan-tanggal' }))).toBeNull();
  });
});

describe('bookingDateLabel', () => {
  it('hari ini, besok, kemarin, dan tanggal lain', () => {
    expect(bookingDateLabel('2026-12-29', '2026-12-29')).toBe('Hari ini, 29 Des 2026');
    expect(bookingDateLabel('2026-12-30', '2026-12-29')).toBe('Besok, 30 Des 2026');
    expect(bookingDateLabel('2026-12-28', '2026-12-29')).toBe('Kemarin, 28 Des 2026');
    expect(bookingDateLabel('2026-12-31', '2026-12-29')).toBe('Kam, 31 Des 2026');
  });

  it('pindah tahun', () => {
    expect(bookingDateLabel('2027-01-01', '2026-12-31')).toBe('Besok, 1 Jan 2027');
  });
});

describe('nextBookingForBarber', () => {
  it('ambil booking Scheduled paling awal hari ini untuk kapster itu', () => {
    const list = [
      app({ id: 'late', appointment_ts: '2026-12-28T16:00:00+07:00' }),
      app({ id: 'early' }),
      app({ id: 'other', barber_id: 'budi' }),
    ];
    expect(nextBookingForBarber(list, 'andi', NOW)?.id).toBe('early');
  });

  it('abaikan booking hari lain, batal, selesai, dan yang telat lebih dari 15 menit', () => {
    const list = [
      app({ id: 'besok', appointment_ts: '2026-12-29T14:00:00+07:00' }),
      app({ id: 'batal', status: 'Cancelled' }),
      app({ id: 'selesai', status: 'Done' }),
      app({ id: 'telat', appointment_ts: '2026-12-28T13:00:00+07:00' }),
      app({ id: 'tanpa-ts', appointment_ts: undefined }),
    ];
    expect(nextBookingForBarber(list, 'andi', NOW)).toBeNull();
  });

  it('booking telat kurang dari 15 menit tetap tampil', () => {
    const list = [app({ id: 'telat', appointment_ts: '2026-12-28T13:20:00+07:00' })];
    expect(nextBookingForBarber(list, 'andi', NOW)?.id).toBe('telat');
    expect(minutesUntilBooking(list[0], NOW)).toBe(-10);
  });
});

describe('activeBookingForBarber', () => {
  it('booking In Progress hari ini milik kapster itu', () => {
    const list = [app({ id: 'jalan', status: 'In Progress' }), app({ id: 'lain', status: 'In Progress', barber_id: 'budi' })];
    expect(activeBookingForBarber(list, 'andi', NOW)?.id).toBe('jalan');
    expect(activeBookingForBarber([app({})], 'andi', NOW)).toBeNull();
  });
});

describe('bookingBlocksWalkin', () => {
  it('bentrok kalau layanan walk-in selesai setelah jam booking', () => {
    const booking = app({}); // 14.00, sekarang 13.30
    expect(bookingBlocksWalkin(booking, 45, NOW)).toBe(true);
    expect(bookingBlocksWalkin(booking, 30, NOW)).toBe(false);
    expect(bookingBlocksWalkin(null, 45, NOW)).toBe(false);
  });
});

describe('chairStates dengan booking', () => {
  it('booking In Progress membuat kursi Sedang Cukur', () => {
    const rows: WalkinQueueEntry[] = [];
    const [chairAndi, chairBudi] = chairStates([andi, budi], rows, [app({ status: 'In Progress' })], NOW);
    expect(chairAndi.status).toBe('serving');
    expect(chairAndi.booking?.id).toBe('b1');
    expect(chairAndi.serving).toBeNull();
    expect(chairBudi.status).toBe('available');
  });

  it('booking berikutnya ikut di kursi yang tersedia', () => {
    const [chairAndi] = chairStates([andi], [], [app({})], NOW);
    expect(chairAndi.status).toBe('available');
    expect(chairAndi.nextBooking?.id).toBe('b1');
  });

  it('tanpa data booking perilaku lama tetap', () => {
    const [chairAndi] = chairStates([andi], []);
    expect(chairAndi.booking).toBeNull();
    expect(chairAndi.nextBooking).toBeNull();
  });
});
