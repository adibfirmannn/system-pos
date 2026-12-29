import React, { useEffect, useMemo, useState } from 'react';
import { X, Receipt } from 'lucide-react';
import { summarizeCashMovements, validateCashMovementInput, type CashMovement } from '../../utils/cashMovements';
import type { CashMovementInput } from '../../hooks/useCashMovements';

interface CashMovementModalProps {
  isOpen: boolean;
  onClose: () => void;
  hasActiveShift: boolean;
  movements: CashMovement[];
  onSave: (input: CashMovementInput) => Promise<void>;
}

const rupiah = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`;

/**
 * Catatan kas keluar (petty cash) untuk shift aktif: uang diambil dari laci, jadi kas seharusnya berkurang.
 * Tip kapster tidak dicatat di sini, tapi diisi langsung saat checkout.
 */
export default function CashMovementModal({ isOpen, onClose, hasActiveShift, movements, onSave }: CashMovementModalProps) {
  const [amount, setAmount] = useState('');
  const [keterangan, setKeterangan] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setAmount('');
    setKeterangan('');
    setError(null);
    setSaved(null);
  }, [isOpen]);

  const expenses = useMemo(() => movements.filter((m) => m.tipe === 'Kas Keluar'), [movements]);
  const summary = useMemo(() => summarizeCashMovements(movements), [movements]);

  if (!isOpen) return null;

  const handleSave = async () => {
    const input: CashMovementInput = {
      tipe: 'Kas Keluar',
      amount: Number(amount),
      metode: 'Tunai',
      barber_id: null,
      keterangan,
    };
    const invalid = validateCashMovementInput(input);
    if (invalid) {
      setError(invalid);
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await onSave(input);
      setSaved(`Kas keluar ${rupiah(input.amount)} tersimpan.`);
      setAmount('');
      setKeterangan('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan. Coba lagi.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 font-sans" data-testid="cash-movement-modal">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-md" onClick={onClose} />
      <div className="relative bg-white text-ink-soft w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl p-6 shadow-premium-lg border border-line anim-zoom-in">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold flex items-center gap-2">
            <Receipt className="w-5 h-5 text-muted" />
            Kas Keluar
          </h3>
          <button onClick={onClose} aria-label="Tutup" className="w-12 h-12 -mr-3 flex items-center justify-center rounded-full hover:bg-tint cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {!hasActiveShift ? (
          <p className="text-sm text-ink-soft bg-tint border border-line rounded-xl p-4">Buka shift dulu sebelum mencatat kas keluar.</p>
        ) : (
          <>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="cash-amount" className="text-[10px] font-bold uppercase tracking-wider">Jumlah</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-bold text-ink-soft/75">Rp</span>
                  <input
                    id="cash-amount"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-12 bg-tint border border-line rounded-xl pl-10 pr-4 text-sm font-mono focus:outline-none focus:border-muted"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="cash-note" className="text-[10px] font-bold uppercase tracking-wider">Keterangan</label>
                <input
                  id="cash-note"
                  type="text"
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') void handleSave(); }}
                  placeholder="Mis. beli galon, sabun, parkir"
                  maxLength={120}
                  className="w-full min-h-12 bg-tint border border-line rounded-xl px-4 text-sm focus:outline-none focus:border-muted"
                />
                <p className="text-[11px] text-ink-soft/75">Uang diambil dari laci, jadi kas seharusnya berkurang.</p>
              </div>

              {error && <p role="alert" className="text-xs font-semibold text-red-600">{error}</p>}
              {saved && !error && <p role="status" className="text-xs font-semibold text-green-700">{saved}</p>}

              <button
                onClick={() => void handleSave()}
                disabled={isSaving}
                data-testid="cash-movement-save"
                className="w-full min-h-12 bg-secondary text-white font-bold uppercase tracking-wider text-xs rounded-xl hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? 'Menyimpan...' : 'Simpan Kas Keluar'}
              </button>
            </div>

            <div className="mt-6 border-t border-line pt-4">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-[10px] font-bold uppercase tracking-wider">Kas keluar shift ini</h4>
                <span className="text-sm font-mono font-bold text-ink" data-testid="cash-sum-expenses">{rupiah(summary.expenses)}</span>
              </div>

              {expenses.length === 0 ? (
                <p className="text-xs text-ink-soft/75">Belum ada catatan.</p>
              ) : (
                <ul className="divide-y divide-line" data-testid="cash-movement-list">
                  {[...expenses].reverse().map((m) => (
                    <li key={m.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold truncate">{m.keterangan || 'Kas keluar'}</div>
                        <div className="text-[11px] text-ink-soft/75">
                          {new Date(m.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })}
                          {m.isPending && ' · belum terkirim'}
                        </div>
                      </div>
                      <span className="font-mono font-bold whitespace-nowrap text-red-600">−{rupiah(m.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
