import { useEffect, useMemo, useState } from 'react';
import { Armchair, Coffee, Loader2, Plus, Scissors, UserRound, X, WifiOff, CreditCard, BellRing, CalendarClock, UserCheck, AlertTriangle } from 'lucide-react';
import type { Appointment, Barber, Treatment, WalkinQueueEntry } from '../types';
import type { NewQueueEntryInput } from '../hooks/useWalkinQueue';
import {
  chairStates,
  formatQueueNo,
  waitingRows,
  waitMinutes,
  pickNextForBarber,
  minutesUntilBooking,
  bookingBlocksWalkin,
  BOOKING_SOON_MIN,
  BOOKING_CHECKIN_WINDOW_MIN,
  DEFAULT_WALKIN_DURATION_MIN,
} from '../utils/walkinQueue';

interface WalkinQueueViewProps {
  rows: WalkinQueueEntry[];
  barbers: Barber[];
  treatments: Treatment[];
  isOnline: boolean;
  isLoading: boolean;
  onAddEntry: (input: NewQueueEntryInput) => Promise<WalkinQueueEntry>;
  onCallNext: (barberId: string) => Promise<WalkinQueueEntry | null>;
  onCancelEntry: (entry: WalkinQueueEntry) => Promise<WalkinQueueEntry>;
  onSettleEntry: (entry: WalkinQueueEntry) => void;
  onToggleBreak: (barber: Barber) => Promise<void>;
  appointments: Appointment[];
  onCheckInBooking: (booking: Appointment) => Promise<void>;
  onSettleBooking: (booking: Appointment) => void;
}

/** Konfirmasi panggil walk-in yang bentrok dengan booking, ditampilkan di dalam kartu kursi. */
interface CallConfirm {
  barberId: string;
  queueNo: number;
  bookingTime: string;
  durationMin: number;
}

function bookingTimingLabel(minutes: number): string {
  if (minutes < 0) return `telat ${-minutes} menit`;
  if (minutes === 0) return 'sekarang';
  return `${minutes} menit lagi`;
}

const ANY_BARBER = '';

const STATUS_STYLE = {
  available: { label: 'Tersedia', badge: 'bg-green-50 text-green-700 border-green-200', ring: 'border-green-300' },
  serving: { label: 'Sedang Cukur', badge: 'bg-secondary text-white border-secondary', ring: 'border-secondary' },
  break: { label: 'Istirahat', badge: 'bg-amber-50 text-amber-700 border-amber-200', ring: 'border-amber-300' },
} as const;

export default function WalkinQueueView({
  rows,
  barbers,
  treatments,
  isOnline,
  isLoading,
  onAddEntry,
  onCallNext,
  onCancelEntry,
  onSettleEntry,
  onToggleBreak,
  appointments,
  onCheckInBooking,
  onSettleBooking,
}: WalkinQueueViewProps) {
  const [name, setName] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [preferredBarberId, setPreferredBarberId] = useState(ANY_BARBER);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [callConfirm, setCallConfirm] = useState<CallConfirm | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const waiting = useMemo(() => waitingRows(rows), [rows]);
  const chairs = useMemo(() => chairStates(barbers, rows, appointments, now), [barbers, rows, appointments, now]);
  const doneToday = rows.filter((r) => r.status === 'Done').length;

  const serviceName = (id: string | null) =>
    id ? treatments.find((t) => t.id === id)?.nama_layanan ?? 'Layanan' : 'Belum pilih layanan';
  const barberName = (id: string | null) =>
    id ? barbers.find((b) => b.id === id)?.nama ?? 'Kapster' : 'Siapa saja';

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (err) {
      console.error('[WalkinQueue] gagal menyimpan:', err);
      setMessage('Gagal menyimpan. Coba lagi.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const entry = await onAddEntry({
        customer_name: name,
        service_id: serviceId || null,
        preferred_barber_id: preferredBarberId || null,
      });
      setName('');
      setServiceId('');
      setPreferredBarberId(ANY_BARBER);
      setMessage(`Nomor antrean ${formatQueueNo(entry.queue_no)} dibuat.`);
    });
  };

  const serviceDuration = (id: string | null) =>
    (id ? treatments.find((t) => t.id === id)?.duration : undefined) ?? DEFAULT_WALKIN_DURATION_MIN;

  const handleCallNext = (barber: Barber, nextBooking: Appointment | null, force = false) => {
    const next = pickNextForBarber(rows, barber.id);
    if (!next) return;
    const durationMin = serviceDuration(next.service_id);
    if (!force && bookingBlocksWalkin(nextBooking, durationMin, now) && nextBooking) {
      setCallConfirm({ barberId: barber.id, queueNo: next.queue_no, bookingTime: nextBooking.startTime, durationMin });
      return;
    }
    setCallConfirm(null);
    return run(async () => {
      const called = await onCallNext(barber.id);
      setMessage(
        called
          ? `${formatQueueNo(called.queue_no)} dipanggil ke kursi ${barber.nama}.`
          : `Tidak ada antrean untuk ${barber.nama}.`,
      );
    });
  };

  return (
    <div className="space-y-4" data-testid="walkin-queue-view">
      {/* Ringkasan */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="bg-white border border-line rounded-2xl px-4 py-3 shadow-premium-sm">
          <p className="text-[10px] font-bold text-muted uppercase tracking-wider">Menunggu</p>
          <p className="text-2xl font-extrabold text-primary" data-testid="queue-waiting-count">{waiting.length}</p>
        </div>
        <div className="bg-white border border-line rounded-2xl px-4 py-3 shadow-premium-sm">
          <p className="text-[10px] font-bold text-muted uppercase tracking-wider">Selesai hari ini</p>
          <p className="text-2xl font-extrabold text-primary">{doneToday}</p>
        </div>
        {!isOnline && (
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            <WifiOff className="w-4 h-4" />
            Offline. Antrean disimpan di tablet dan dikirim saat online.
          </div>
        )}
        {isLoading && <Loader2 className="w-5 h-5 animate-spin text-muted" />}
        {message && (
          <p className="text-xs font-semibold text-ink-soft bg-tint border border-line rounded-xl px-3 py-2" role="status">
            {message}
          </p>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* Kiri: tambah + daftar tunggu */}
        <section className="space-y-4">
          <form onSubmit={handleAdd} className="bg-white border border-line rounded-2xl p-4 shadow-premium-sm space-y-3">
            <h3 className="text-sm font-bold text-primary flex items-center gap-2">
              <Plus className="w-4 h-4" /> Tamu Datang
            </h3>
            <input
              id="queue-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={150}
              placeholder="Nama tamu (boleh kosong)"
              className="w-full h-12 px-3 rounded-xl border border-line text-sm focus:outline-none focus:border-secondary"
            />
            <select
              id="queue-service"
              value={serviceId}
              onChange={(e) => setServiceId(e.target.value)}
              className="w-full h-12 px-3 rounded-xl border border-line text-sm bg-white"
            >
              <option value="">Layanan (pilih nanti)</option>
              {treatments.map((t) => (
                <option key={t.id} value={t.id}>{t.nama_layanan}</option>
              ))}
            </select>
            <select
              id="queue-barber"
              value={preferredBarberId}
              onChange={(e) => setPreferredBarberId(e.target.value)}
              className="w-full h-12 px-3 rounded-xl border border-line text-sm bg-white"
            >
              <option value={ANY_BARBER}>Kapster: siapa saja</option>
              {barbers.map((b) => (
                <option key={b.id} value={b.id}>Kapster: {b.nama}</option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busy}
              className="w-full h-12 rounded-xl bg-secondary text-white text-sm font-bold hover:bg-primary disabled:opacity-50 cursor-pointer"
            >
              Ambil Nomor Antrean
            </button>
          </form>

          <div className="bg-white border border-line rounded-2xl p-4 shadow-premium-sm">
            <h3 className="text-sm font-bold text-primary mb-3">Daftar Tunggu</h3>
            {waiting.length === 0 ? (
              <p className="text-xs text-muted py-6 text-center">Belum ada tamu menunggu.</p>
            ) : (
              <ul className="space-y-2" data-testid="queue-waiting-list">
                {waiting.map((entry, idx) => (
                  <li key={entry.id} className="flex items-center gap-3 border border-line rounded-xl p-3" data-testid="queue-waiting-item">
                    <span className="text-lg font-extrabold text-primary w-16">{formatQueueNo(entry.queue_no)}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-ink truncate">{entry.customer_name || 'Tamu'}</p>
                      <p className="text-[11px] text-muted truncate">
                        {serviceName(entry.service_id)} · {barberName(entry.preferred_barber_id)}
                      </p>
                      <p className="text-[11px] text-muted">
                        Urutan {idx + 1} · menunggu {waitMinutes(entry, now)} menit
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => run(() => onCancelEntry(entry))}
                      disabled={busy}
                      aria-label={`Batalkan ${formatQueueNo(entry.queue_no)}`}
                      className="w-12 h-12 rounded-xl border border-line text-muted hover:text-red-600 hover:border-red-200 flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Kanan: status kursi. Di portrait (< lg) tampil paling atas supaya tidak perlu scroll */}
        <section className="space-y-3 order-first lg:order-none">
          <h3 className="text-sm font-bold text-primary flex items-center gap-2">
            <Armchair className="w-4 h-4" /> Status Kursi
          </h3>
          {chairs.length === 0 ? (
            <p className="text-xs text-muted bg-white border border-line rounded-2xl p-6 text-center">
              Belum ada kapster aktif. Tambahkan di menu Staf & Kapster.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {chairs.map(({ barber, status, serving, booking, nextBooking }) => {
                const style = STATUS_STYLE[status];
                const hasNext = pickNextForBarber(rows, barber.id) !== null;
                const busyChair = Boolean(serving || booking);
                const untilBooking = nextBooking ? minutesUntilBooking(nextBooking, now) : null;
                const bookingSoon = untilBooking !== null && untilBooking <= BOOKING_SOON_MIN;
                const canCheckIn = !busyChair && untilBooking !== null && untilBooking <= BOOKING_CHECKIN_WINDOW_MIN;
                const confirm = callConfirm?.barberId === barber.id ? callConfirm : null;
                return (
                  <article
                    key={barber.id}
                    className={`bg-white border-2 ${style.ring} rounded-2xl p-4 shadow-premium-sm space-y-3`}
                    data-testid="queue-chair"
                    data-status={status}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-base font-bold text-primary flex items-center gap-2 truncate">
                        <UserRound className="w-4 h-4 shrink-0" /> {barber.nama}
                      </p>
                      <span className={`text-[10px] font-bold uppercase tracking-wider border rounded-full px-2.5 py-1 ${style.badge}`}>
                        {booking ? `${style.label} · Booking` : style.label}
                      </span>
                    </div>

                    {serving ? (
                      <div className="bg-tint rounded-xl p-3">
                        <p className="text-2xl font-extrabold text-primary">{formatQueueNo(serving.queue_no)}</p>
                        <p className="text-xs font-semibold text-ink-soft truncate">{serving.customer_name || 'Tamu'}</p>
                        <p className="text-[11px] text-muted truncate">{serviceName(serving.service_id)}</p>
                      </div>
                    ) : booking ? (
                      <div className="bg-tint rounded-xl p-3" data-testid="queue-chair-booking">
                        <p className="text-[10px] font-bold text-muted uppercase tracking-wider">Booking {booking.startTime}</p>
                        <p className="text-base font-extrabold text-primary truncate">{booking.patientName}</p>
                        <p className="text-[11px] text-muted truncate">{booking.label}</p>
                      </div>
                    ) : (
                      <p className="text-xs text-muted min-h-[3rem] flex items-center">
                        {status === 'break' ? 'Kapster sedang istirahat.' : 'Kursi kosong.'}
                      </p>
                    )}

                    {nextBooking && untilBooking !== null && (
                      <div
                        className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                          bookingSoon ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-white border-line text-ink-soft'
                        }`}
                        data-testid="queue-chair-next-booking"
                        data-soon={bookingSoon}
                      >
                        <CalendarClock className="w-4 h-4 shrink-0 mt-0.5" />
                        <p className="min-w-0">
                          <span className="font-bold">Booking {nextBooking.startTime}</span> · {nextBooking.patientName}
                          <span className="block text-[11px] opacity-80 truncate">
                            {nextBooking.label} · {bookingTimingLabel(untilBooking)}
                          </span>
                        </p>
                      </div>
                    )}

                    {canCheckIn && nextBooking && (
                      <button
                        type="button"
                        onClick={() => run(() => onCheckInBooking(nextBooking))}
                        disabled={busy}
                        className="w-full h-12 rounded-xl border-2 border-secondary text-secondary text-xs font-bold flex items-center justify-center gap-2 hover:bg-tint cursor-pointer disabled:opacity-50"
                      >
                        <UserCheck className="w-4 h-4" /> Pelanggan Datang ({nextBooking.patientName})
                      </button>
                    )}

                    {confirm && (
                      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2" role="alert">
                        <p className="text-xs font-semibold text-amber-900 flex gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          {barber.nama} ada booking {confirm.bookingTime}. Layanan {formatQueueNo(confirm.queueNo)} sekitar {confirm.durationMin} menit, bisa melewati jam booking. Tetap panggil?
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleCallNext(barber, nextBooking, true)}
                            disabled={busy}
                            className="flex-1 h-12 rounded-xl bg-secondary text-white text-xs font-bold hover:bg-primary cursor-pointer disabled:opacity-50"
                          >
                            Tetap Panggil
                          </button>
                          <button
                            type="button"
                            onClick={() => setCallConfirm(null)}
                            className="flex-1 h-12 rounded-xl border border-line bg-white text-xs font-bold text-ink-soft hover:bg-tint cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex gap-2">
                      {busyChair ? (
                        <button
                          type="button"
                          onClick={() => (serving ? onSettleEntry(serving) : booking && onSettleBooking(booking))}
                          className="flex-1 h-12 rounded-xl bg-secondary text-white text-xs font-bold flex items-center justify-center gap-2 hover:bg-primary cursor-pointer"
                        >
                          <CreditCard className="w-4 h-4" /> Selesai & Bayar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleCallNext(barber, nextBooking)}
                          disabled={busy || status === 'break' || !hasNext || Boolean(confirm)}
                          className="flex-1 h-12 rounded-xl bg-secondary text-white text-xs font-bold flex items-center justify-center gap-2 hover:bg-primary disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <BellRing className="w-4 h-4" /> Panggil Berikutnya
                        </button>
                      )}
                      {!busyChair && (
                        <button
                          type="button"
                          onClick={() => run(() => onToggleBreak(barber))}
                          disabled={busy}
                          className="h-12 px-3 rounded-xl border border-line text-xs font-bold text-ink-soft flex items-center gap-1.5 hover:bg-tint cursor-pointer disabled:opacity-50"
                        >
                          {status === 'break' ? <Scissors className="w-4 h-4" /> : <Coffee className="w-4 h-4" />}
                          {status === 'break' ? 'Kembali' : 'Istirahat'}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
