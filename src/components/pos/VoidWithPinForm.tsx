import { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { isValidPin, voidTransactionWithPin } from '../../utils/voidTransaction';

interface VoidWithPinFormProps {
  transactionId: string;
  isOnline: boolean;
  /** Dipanggil setelah nota berhasil dibatalkan di server. */
  onVoided: () => void;
}

/** Tombol + form void nota: alasan dan PIN Owner 6 digit, dicek di server. */
export default function VoidWithPinForm({ transactionId, isOnline, onVoided }: VoidWithPinFormProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const reset = () => {
    setIsOpen(false);
    setReason('');
    setPin('');
    setError('');
  };

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        data-testid="void-open"
        className="w-full min-h-12 bg-zinc-50 text-[#C85C5C] font-bold uppercase tracking-wider text-[10px] rounded-xl hover:bg-rose-50 transition-colors border border-line cursor-pointer"
      >
        Void Transaksi (Pembatalan)
      </button>
    );
  }

  const canSubmit = isOnline && reason.trim().length > 0 && isValidPin(pin) && !isSubmitting;

  const submit = async () => {
    if (!canSubmit) return;
    setIsSubmitting(true);
    setError('');
    try {
      const result = await voidTransactionWithPin(transactionId, reason, pin);
      if (result.ok) {
        reset();
        onVoided();
      } else {
        setError(result.message);
        setPin('');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-tint border border-line rounded-2xl p-3.5 space-y-3 text-left" data-testid="void-form">
      <p className="text-[11px] font-bold uppercase tracking-wider text-[#C85C5C] flex items-center gap-1.5">
        <ShieldAlert className="w-4 h-4" /> Void wajib PIN Owner
      </p>
      {!isOnline && (
        <p className="text-[11px] text-amber-700">Sedang offline. Void hanya bisa dilakukan saat online.</p>
      )}
      <input
        type="text"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Alasan void, contoh: salah input layanan"
        aria-label="Alasan void"
        className="w-full h-12 text-sm px-3 rounded-xl border border-line bg-white focus:outline-none focus:border-muted text-ink-soft font-semibold"
      />
      <input
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        value={pin}
        onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
        placeholder="PIN Owner (6 digit)"
        aria-label="PIN Owner"
        className="w-full h-12 text-sm px-3 rounded-xl border border-line bg-white focus:outline-none focus:border-muted text-ink-soft font-bold tracking-[0.4em]"
      />
      {error && <p className="text-[11px] font-semibold text-[#C85C5C]" data-testid="void-error">{error}</p>}
      <div className="flex gap-2">
        <button
          onClick={reset}
          className="flex-1 h-12 bg-white border border-line text-ink-soft font-bold uppercase tracking-wider text-[10px] rounded-xl cursor-pointer hover:bg-tint"
        >
          Batal
        </button>
        <button
          onClick={submit}
          disabled={!canSubmit}
          data-testid="void-submit"
          className="flex-1 h-12 bg-[#C85C5C] text-white font-bold uppercase tracking-wider text-[10px] rounded-xl cursor-pointer hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isSubmitting ? 'Memproses...' : 'Konfirmasi Void'}
        </button>
      </div>
    </div>
  );
}
