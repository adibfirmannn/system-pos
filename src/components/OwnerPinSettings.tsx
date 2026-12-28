import { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { isValidPin } from '../utils/voidTransaction';

interface OwnerPinSettingsProps {
  ownerUserId: string;
  isOnline: boolean;
}

/** Owner mengatur PIN 6 digit untuk menyetujui void nota. Wajib online (PIN di-hash di server). */
export default function OwnerPinSettings({ ownerUserId, isOnline }: OwnerPinSettingsProps) {
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [oldPin, setOldPin] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;
    (async () => {
      const { supabase } = await import('../lib/supabaseClient');
      const { data, error } = await supabase.rpc('has_owner_pin', { p_user_id: ownerUserId });
      if (!cancelled && !error) setHasPin(Boolean(data));
    })();
    return () => { cancelled = true; };
  }, [isOnline, ownerUserId]);

  const mismatch = confirmPin.length === 6 && pin !== confirmPin;
  const canSave = isOnline && isValidPin(pin) && pin === confirmPin && (!hasPin || isValidPin(oldPin)) && !isSaving;

  const save = async () => {
    if (!canSave) return;
    setIsSaving(true);
    setMessage(null);
    try {
      const { supabase } = await import('../lib/supabaseClient');
      const { error } = await supabase.rpc('set_owner_pin', { p_user_id: ownerUserId, p_pin: pin, p_old_pin: hasPin ? oldPin : null });
      if (error) {
        setMessage({ ok: false, text: error.message || 'Gagal menyimpan PIN.' });
      } else {
        setHasPin(true);
        setOldPin('');
        setPin('');
        setConfirmPin('');
        setMessage({ ok: true, text: 'PIN Owner tersimpan.' });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const onlyDigits = (v: string) => v.replace(/\D/g, '').slice(0, 6);

  return (
    <div className="bg-white border border-line-strong rounded-xl p-6 shadow-sm space-y-4" data-testid="owner-pin-settings">
      <div>
        <h3 className="text-sm font-semibold text-ink-soft flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-primary" /> PIN Owner untuk Void
        </h3>
        <p className="text-xs text-muted mt-1">
          Kasir wajib memasukkan PIN ini untuk membatalkan nota.{' '}
          {hasPin === null ? '' : hasPin ? 'Status: PIN Anda sudah diatur. Ganti PIN wajib PIN lama.' : 'Status: PIN Anda belum diatur.'}
        </p>
      </div>
      {!isOnline && <p className="text-xs text-amber-700">Sedang offline. PIN hanya bisa diatur saat online.</p>}
      {hasPin && (
        <input
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          value={oldPin}
          onChange={(e) => setOldPin(onlyDigits(e.target.value))}
          placeholder="PIN lama"
          aria-label="PIN lama"
          className="w-full h-12 px-3 rounded-xl border border-line bg-white text-sm font-bold tracking-[0.4em] focus:outline-none focus:border-secondary"
        />
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          value={pin}
          onChange={(e) => setPin(onlyDigits(e.target.value))}
          placeholder="PIN baru (6 digit)"
          aria-label="PIN baru"
          className="h-12 px-3 rounded-xl border border-line bg-white text-sm font-bold tracking-[0.4em] focus:outline-none focus:border-secondary"
        />
        <input
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          value={confirmPin}
          onChange={(e) => setConfirmPin(onlyDigits(e.target.value))}
          placeholder="Ulangi PIN"
          aria-label="Ulangi PIN"
          className="h-12 px-3 rounded-xl border border-line bg-white text-sm font-bold tracking-[0.4em] focus:outline-none focus:border-secondary"
        />
      </div>
      {mismatch && <p className="text-xs text-[#C85C5C]">PIN tidak sama.</p>}
      {message && <p className={`text-xs font-semibold ${message.ok ? 'text-emerald-700' : 'text-[#C85C5C]'}`}>{message.text}</p>}
      <button
        onClick={save}
        disabled={!canSave}
        data-testid="owner-pin-save"
        className="h-12 px-6 bg-secondary text-white font-bold uppercase tracking-wider text-xs rounded-xl hover:bg-primary disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
      >
        {hasPin ? 'Ganti PIN' : 'Simpan PIN'}
      </button>
    </div>
  );
}
