import React, { useEffect, useRef, useState } from 'react';
import { DayPicker, type Matcher } from 'react-day-picker';
import { id as localeId } from 'react-day-picker/locale';
import 'react-day-picker/style.css';
import { CalendarDays, ChevronDown } from 'lucide-react';

interface DateRangeInputProps {
  /** Tanggal mulai, format YYYY-MM-DD */
  from: string;
  /** Tanggal akhir, format YYYY-MM-DD */
  to: string;
  /** Tanggal terakhir yang boleh dipilih (biasanya hari ini), format YYYY-MM-DD */
  max: string;
  /** Batas panjang rentang dalam hari (termasuk hari mulai). Kosong = tanpa batas. */
  maxDays?: number;
  onChange: (from: string, to: string) => void;
  testId?: string;
}

const toDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const toYmd = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const formatLabel = (from: string, to: string) => {
  const a = toDate(from);
  const b = toDate(to);
  const full: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
  if (from === to) return a.toLocaleDateString('id-ID', full);
  const sameYear = a.getFullYear() === b.getFullYear();
  const start = a.toLocaleDateString('id-ID', sameYear ? { day: 'numeric', month: 'short' } : full);
  return `${start} – ${b.toLocaleDateString('id-ID', full)}`;
};

/**
 * Satu kotak untuk memilih rentang tanggal: tap kotak, tap tanggal mulai, lalu tap tanggal akhir.
 * Tap tanggal yang sama dua kali = satu hari saja.
 */
export default function DateRangeInput({ from, to, max, maxDays, onChange, testId }: DateRangeInputProps) {
  const [isOpen, setIsOpen] = useState(false);
  // Tanggal mulai yang sudah dipilih, menunggu tanggal akhir
  const [pendingFrom, setPendingFrom] = useState<Date | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointer = (e: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) setIsOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('pointerdown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  const open = () => {
    setPendingFrom(null);
    setIsOpen((v) => !v);
  };

  const maxDate = toDate(max);
  const disabled: Matcher[] = [{ after: maxDate }];
  if (pendingFrom) {
    disabled.push({ before: pendingFrom });
    if (maxDays) disabled.push({ after: addDays(pendingFrom, maxDays - 1) });
  }

  const handleDayClick = (day: Date) => {
    if (!pendingFrom) {
      setPendingFrom(day);
      return;
    }
    onChange(toYmd(pendingFrom), toYmd(day));
    setPendingFrom(null);
    setIsOpen(false);
  };

  const selected = pendingFrom ? { from: pendingFrom, to: undefined } : { from: toDate(from), to: toDate(to) };

  return (
    <div className="relative" ref={wrapperRef}>
      <button
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        data-testid={testId}
        className="h-12 px-4 flex items-center gap-2 border border-line rounded-xl bg-white text-sm font-semibold text-ink-soft hover:bg-tint cursor-pointer focus:outline-none focus:border-secondary"
      >
        <CalendarDays className="w-4 h-4 text-muted" />
        <span className="whitespace-nowrap">{formatLabel(from, to)}</span>
        <ChevronDown className={`w-4 h-4 text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Pilih rentang tanggal"
          data-testid={testId ? `${testId}-calendar` : undefined}
          className="date-range-calendar absolute z-40 mt-2 left-0 bg-white border border-line rounded-2xl shadow-premium-lg p-3"
        >
          <p className="text-[11px] font-semibold text-muted px-1 pb-1">
            {pendingFrom
              ? `Pilih tanggal akhir${maxDays ? ` (maks. ${maxDays} hari)` : ''}`
              : 'Pilih tanggal mulai'}
          </p>
          <DayPicker
            mode="range"
            locale={localeId}
            selected={selected}
            onDayClick={(day, modifiers) => {
              if (!modifiers.disabled) handleDayClick(day);
            }}
            disabled={disabled}
            defaultMonth={pendingFrom ?? toDate(to)}
            endMonth={maxDate}
            weekStartsOn={1}
          />
        </div>
      )}
    </div>
  );
}
