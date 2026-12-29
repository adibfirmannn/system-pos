import React, { useEffect, useRef, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import { id as localeId } from 'react-day-picker/locale';
import 'react-day-picker/style.css';

interface DatePickerButtonProps {
  /** Tanggal terpilih, format YYYY-MM-DD */
  value: string;
  onChange: (ymd: string) => void;
  /** Isi tombol (mis. "Hari ini, 29 Des 2026") */
  label: string;
  className?: string;
  testId?: string;
}

const toDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const toYmd = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** Tombol berisi tanggal; tap untuk membuka kalender dan memilih satu tanggal. */
export default function DatePickerButton({ value, onChange, label, className = '', testId }: DatePickerButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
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

  return (
    <div className="relative" ref={wrapperRef}>
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        data-testid={testId}
        className={className}
      >
        {label}
      </button>
      {isOpen && (
        <div
          role="dialog"
          aria-label="Pilih tanggal"
          data-testid={testId ? `${testId}-calendar` : undefined}
          className="date-range-calendar absolute z-40 mt-2 left-1/2 -translate-x-1/2 bg-white border border-line rounded-2xl shadow-premium-lg p-3"
        >
          <DayPicker
            mode="single"
            locale={localeId}
            selected={toDate(value)}
            onDayClick={(day) => {
              onChange(toYmd(day));
              setIsOpen(false);
            }}
            defaultMonth={toDate(value)}
            weekStartsOn={1}
          />
        </div>
      )}
    </div>
  );
}
