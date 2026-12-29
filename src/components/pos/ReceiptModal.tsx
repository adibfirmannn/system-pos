import { SHOP_PROFILE, PAYMENT_METHOD_LABEL } from '../../config/shopProfile';
import React from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle, FileText, Phone, Instagram, MapPin, Sparkle, Heart, Wallet, RotateCcw, MessageCircle, Send } from 'lucide-react';
import { CartItem, Customer, Discount, CashShift, Barber } from '../../types';
import { cartLineKey } from '../../utils/cartLines';
import { HistoryStatus } from '../../utils/transactionHistory';
import { buildWhatsAppReceiptText, buildWhatsAppUrl, normalizeWhatsAppNumber } from '../../utils/whatsappReceipt';
import VoidWithPinForm from './VoidWithPinForm';

interface ReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeShift: CashShift | null;
  capturedCustomerName: string;
  activeCustomer: Customer;
  CHECKOUT_V2_ENABLED: boolean;
  paymentMethod: 'Cash' | 'QRIS' | 'Bank Transfer';
  isOnline: boolean;
  offlineVerificationMode: 'sender' | 'photo';
  senderName: string;
  cart: CartItem[];
  subtotal: number;
  discountAmount: number;
  activeDiscount: Discount | null;
  grandTotal: number;
  /** Dipanggil setelah void berhasil (PIN Owner dicek di server). Tanpa ini tombol void tidak tampil. */
  onVoided?: () => void;
  transactionId?: string | null;
  transactionAt?: string | null;
  /** Untuk menampilkan nama kapster per layanan di nota */
  barbers?: Barber[];
  /** Diisi saat cetak ulang dari Riwayat: sembunyikan input uang & void, status dari nota. */
  reprintStatus?: HistoryStatus;
  /** Nomor HP pelanggan untuk isian awal "Kirim Struk WA" (boleh kosong, kasir bisa mengetik). */
  customerPhone?: string | null;
  /** Tip kapster saat checkout (di luar total nota). */
  tipAmount?: number;
  tipBarberName?: string | null;
  /** Pesan kalau tip gagal disimpan (nota tetap tersimpan). */
  tipWarning?: string | null;
}

export default function ReceiptModal({
  isOpen,
  onClose,
  activeShift,
  capturedCustomerName,
  activeCustomer,
  CHECKOUT_V2_ENABLED,
  paymentMethod,
  isOnline,
  offlineVerificationMode,
  senderName,
  cart,
  barbers = [],
  subtotal,
  discountAmount,
  activeDiscount,
  grandTotal,
  onVoided,
  transactionId,
  transactionAt,
  reprintStatus,
  customerPhone,
  tipAmount = 0,
  tipBarberName = null,
  tipWarning = null,
}: ReceiptModalProps) {
  // Hook harus dipanggil sebelum early return (aturan hooks React)
  const [customCashPaid, setCustomCashPaid] = React.useState<string>('');
  const [isWaFormOpen, setIsWaFormOpen] = React.useState(false);
  const [waPhone, setWaPhone] = React.useState('');
  const [waError, setWaError] = React.useState('');

  // Modal di Terminal POS tetap ter-mount, jadi isian WA direset setiap kali dibuka.
  React.useEffect(() => {
    if (isOpen) {
      setIsWaFormOpen(false);
      // Nomor tidak valid (mis. pelanggan tamu 000000000000) tidak dijadikan isian awal.
      setWaPhone(normalizeWhatsAppNumber(customerPhone) ? customerPhone || '' : '');
      setWaError('');
    }
  }, [isOpen, customerPhone]);

  if (!isOpen) return null;

  const isReprint = Boolean(reprintStatus);
  const statusLabel = reprintStatus
    ? { Done: 'CLOUD SYNCED', Voided: 'DIBATALKAN', Pending: 'TERCATAT LOKAL' }[reprintStatus]
    : (isOnline ? 'CLOUD SYNCED' : 'TERCATAT LOKAL');

  const currentCustomerName = CHECKOUT_V2_ENABLED ? capturedCustomerName : activeCustomer.name;
  const kasirName = (activeShift?.operator_name || 'Front Desk').toUpperCase();
  // Waktu nota = waktu transaksi dibuat, bukan waktu layar dibuka
  const txDate = transactionAt ? new Date(transactionAt) : new Date();
  const formattedDate = txDate.toLocaleString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Jakarta' });
  const formattedTime = txDate.toLocaleString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).replace('.', ':');
  const receiptNumber = transactionId ? transactionId.slice(0, 8).toUpperCase() : '-';
  const paymentLabel = PAYMENT_METHOD_LABEL[paymentMethod] || paymentMethod;
  
  // Calculate cash & change dynamically based on input, default to grandTotal if empty or non-cash
  // Yang dibayar pelanggan = total nota + tip (tip tidak masuk omset)
  const tip = !isReprint && tipAmount > 0 ? Math.round(tipAmount) : 0;
  const amountDue = grandTotal + tip;
  const cashPaidVal = customCashPaid ? parseFloat(customCashPaid) : amountDue;
  // Cetak ulang: uang diterima tidak disimpan, jadi tampilkan sebesar total tanpa kembalian
  const cashPaid = paymentMethod === 'Cash' && !isReprint ? (isNaN(cashPaidVal) ? amountDue : cashPaidVal) : amountDue;
  const changeAmount = Math.max(0, cashPaid - amountDue);

  // Nota yang dibatalkan tidak dikirim ke pelanggan.
  const canSendWhatsApp = reprintStatus !== 'Voided';

  const handleSendWhatsApp = () => {
    const phone = normalizeWhatsAppNumber(waPhone);
    if (!phone) {
      setWaError('Nomor WhatsApp tidak valid. Contoh: 081234567890.');
      return;
    }
    setWaError('');
    const text = buildWhatsAppReceiptText({
      shopName: SHOP_PROFILE.name,
      receiptNumber,
      date: formattedDate,
      time: formattedTime,
      cashierName: activeShift?.operator_name || null,
      customerName: currentCustomerName,
      lines: cart.map((item) => ({
        name: item.treatment.nama_layanan,
        quantity: item.quantity,
        price: item.treatment.harga_jual,
        barberName: item.barberId ? barbers.find((b) => b.id === item.barberId)?.nama ?? null : null,
      })),
      subtotal,
      discountAmount,
      discountLabel: activeDiscount?.nama ?? null,
      grandTotal,
      tipAmount: tip,
      tipBarberName,
      paymentLabel,
      footerNote: SHOP_PROFILE.footerNote,
    });
    window.open(buildWhatsAppUrl(phone, text), '_blank', 'noopener');
  };

  // Portal ke body supaya modal tidak tertutup sidebar (z-40) di layar 768px.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 font-sans">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-md" onClick={onClose} />
      
      {/* Modal Container */}
      <div className="relative bg-white text-ink-soft max-w-sm w-full rounded-3xl p-6 shadow-premium-lg border border-line max-h-[90vh] overflow-y-auto anim-zoom-in">
        
        {/* Success Header */}
        {isReprint ? (
        <div className="flex flex-col items-center text-center no-print">
          <FileText className="text-secondary w-10 h-10 mb-3" />
          <h3 className="text-base font-bold text-ink-soft">Cetak Ulang Nota</h3>
          <p className="text-[10px] text-zinc-500 font-semibold mt-1">Salinan nota dari riwayat transaksi.</p>
        </div>
        ) : (
        <div className="flex flex-col items-center text-center no-print">
          <CheckCircle className="text-[#4F8A6B] w-12 h-12 mb-3 animate-bounce" />
          <h3 className="text-base font-bold text-ink-soft">Transaksi Sukses!</h3>
          <p className="text-[10px] text-zinc-500 font-semibold mt-1">
            {isOnline
              ? 'Transaksi tersimpan ke server. Cetak struk dengan tombol di bawah.'
              : 'Sedang offline: transaksi disimpan di tablet dan dikirim otomatis saat online.'}
          </p>
          {tipWarning && (
            <p role="alert" className="text-[11px] text-red-600 font-semibold mt-2">{tipWarning}</p>
          )}
        </div>
        )}

        {/* 58mm Thermal Simulation (Pure Black & White) */}
        <div className="mt-6 flex justify-center">
          <div
            id="thermal-receipt-area"
            className="w-[240px] bg-white border border-zinc-200 rounded-lg shadow-inner text-zinc-950 p-3 select-all relative overflow-hidden animate-fade-in"
            style={{ 
              boxShadow: 'inset 0 0 0 1px #E4E4E7, 2px 2px 8px rgba(0,0,0,0.02)',
              fontFamily: 'Georgia, serif' 
            }}
          >
            {/* Header */}
            <div className="flex flex-col items-center mb-2">
              <h1 className="text-[12px] font-bold text-center uppercase tracking-[0.08em] text-zinc-900 font-serif leading-tight mt-1">
                {SHOP_PROFILE.name}
              </h1>
              
              {/* Divider Line with Diamond Center */}
              <div className="w-full flex items-center justify-center my-1.5 opacity-80">
                <div className="h-[0.5px] bg-zinc-900 flex-1" />
                <div className="mx-1 text-[8px] text-zinc-900">✦</div>
                <div className="h-[0.5px] bg-zinc-900 flex-1" />
              </div>

              {/* Contact Info (dari src/config/shopProfile.ts, baris kosong tidak dicetak) */}
              <div className="w-full text-[7.5px] text-zinc-700 leading-relaxed text-center space-y-0.5">
                {SHOP_PROFILE.phone && (
                  <div className="flex items-center justify-center gap-1">
                    <Phone className="w-2.5 h-2.5 shrink-0 text-zinc-800" />
                    <span>{SHOP_PROFILE.phone}</span>
                  </div>
                )}
                {SHOP_PROFILE.instagram && (
                  <div className="flex items-center justify-center gap-1">
                    <Instagram className="w-2.5 h-2.5 shrink-0 text-zinc-800" />
                    <span>{SHOP_PROFILE.instagram}</span>
                  </div>
                )}
                {SHOP_PROFILE.address && (
                  <div className="flex items-center justify-center gap-0.5 px-1 mt-0.5">
                    <MapPin className="w-2.5 h-2.5 shrink-0 text-zinc-800 mt-0.5 self-start" />
                    <span className="leading-tight text-zinc-600">{SHOP_PROFILE.address}</span>
                  </div>
                )}
              </div>

              <div className="w-full h-[0.5px] bg-zinc-900 my-2 opacity-60" />
              <p className="text-[9px] font-bold tracking-[0.2em] text-zinc-900 font-serif my-0.5">
                {isReprint ? 'NOTA KASIR (SALINAN)' : 'NOTA KASIR'}
              </p>
              {reprintStatus === 'Voided' && (
                <p className="text-[12px] font-bold tracking-[0.2em] text-zinc-900 border-2 border-zinc-900 px-2 py-0.5 mt-1" data-testid="receipt-voided-mark">
                  DIBATALKAN
                </p>
              )}
            </div>

            {/* Metadata Section (Formatted with font-mono & strict spacing) */}
            <div className="w-full border-t border-b border-zinc-900 py-1.5 my-2 space-y-0.5 text-[8.5px] font-mono text-zinc-900">
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>No. Nota</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span className="font-bold">{receiptNumber}</span>
              </div>
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Tanggal</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span>{formattedDate}</span>
              </div>
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Jam</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span>{formattedTime}</span>
              </div>
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Kasir</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span className="font-bold">{kasirName}</span>
              </div>
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Pelanggan</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span className="font-bold break-all" style={{ maxWidth: '138px' }}>{currentCustomerName}</span>
              </div>
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Status</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span className="font-bold">{statusLabel}</span>
              </div>
              <div className="flex w-full">
                <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Metode</span>
                <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                <span className="font-bold">{paymentLabel}</span>
              </div>
              {!isReprint && !isOnline && paymentMethod !== 'Cash' && (
                <div className="flex w-full">
                  <span className="inline-block" style={{ width: '72px', flexShrink: 0 }}>Verif.</span>
                  <span className="inline-block text-center" style={{ width: '10px', flexShrink: 0 }}>:</span>
                  <span className="font-medium">
                    {offlineVerificationMode === 'photo' ? 'JPEG OK' : senderName}
                  </span>
                </div>
              )}
            </div>

            {/* Layout Table using HTML Table for continuous dotted borders and perfect alignment */}
            <table className="w-full border-collapse font-mono text-[8px] text-zinc-900 mt-2">
              <thead>
                <tr className="border-t border-b border-zinc-900 font-bold">
                  <th className="text-left py-1 font-bold" style={{ width: '105px', paddingLeft: '1px' }}>LAYANAN</th>
                  <th className="border-l border-zinc-300 border-dotted text-center py-1 font-bold" style={{ width: '25px' }}>QTY</th>
                  <th className="border-l border-zinc-300 border-dotted text-center py-1 font-bold" style={{ width: '40px' }}>HARGA</th>
                  <th className="border-l border-zinc-300 border-dotted text-right py-1 pr-1 font-bold" style={{ width: '50px' }}>SUBTOTAL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {cart.map((item, idx) => (
                  <tr key={cartLineKey(item)} className={idx % 2 === 1 ? 'bg-zinc-50' : ''}>
                    {/* Layanan Name with Sparkle Icon */}
                    <td className="py-1 text-left align-top" style={{ width: '105px', paddingLeft: '1px' }}>
                      <div className="flex items-start gap-1 pr-0.5">
                        <Sparkle className="w-2 h-2 text-zinc-700 shrink-0 mt-0.5" />
                        <span className="leading-tight break-words font-medium">
                          {item.treatment.nama_layanan}
                          {item.barberId && (
                            <span className="block text-[8px] text-zinc-500 font-normal" data-testid="receipt-line-barber">
                              Kapster: {barbers.find((b) => b.id === item.barberId)?.nama ?? '-'}
                            </span>
                          )}
                        </span>
                      </div>
                    </td>
                    {/* Qty */}
                    <td className="border-l border-zinc-300 border-dotted text-center align-middle font-bold" style={{ width: '25px' }}>
                      {item.quantity}
                    </td>
                    {/* Harga */}
                    <td className="border-l border-zinc-300 border-dotted text-center align-middle text-zinc-700" style={{ width: '40px' }}>
                      {(item.treatment.harga_jual / 1000).toFixed(0)}.000
                    </td>
                    {/* Subtotal */}
                    <td className="border-l border-zinc-300 border-dotted text-right pr-1 align-middle font-bold" style={{ width: '50px' }}>
                      {((item.treatment.harga_jual * item.quantity) / 1000).toFixed(0)}.000
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals Section */}
            <div className="border-t border-zinc-900 mt-1 pt-1.5 space-y-1 text-[8.5px] font-mono">
              <div className="flex justify-between items-center text-zinc-700">
                <span>SUBTOTAL</span>
                <span className="font-medium text-zinc-900">Rp {subtotal.toLocaleString('id-ID')}</span>
              </div>
              {discountAmount > 0 && (activeDiscount || isReprint) && (
                <div className="flex justify-between items-center text-zinc-700">
                  <span>DISKON{activeDiscount ? ` (${activeDiscount.nama})` : ''}</span>
                  <span className="font-bold text-zinc-950">- Rp {discountAmount.toLocaleString('id-ID')}</span>
                </div>
              )}
              
              <div className="border-t border-zinc-900 border-double pt-1.5 mt-1 text-[10px] font-bold flex justify-between items-center text-zinc-950 font-serif">
                <span>TOTAL</span>
                <span>Rp {grandTotal.toLocaleString('id-ID')}</span>
              </div>
              {tip > 0 && (
                <>
                  <div className="flex justify-between items-center text-zinc-700" data-testid="receipt-tip">
                    <span>TIP{tipBarberName ? ` (${tipBarberName})` : ''}</span>
                    <span className="font-medium text-zinc-900">Rp {tip.toLocaleString('id-ID')}</span>
                  </div>
                  <div className="flex justify-between items-center font-bold text-zinc-950">
                    <span>DIBAYAR</span>
                    <span>Rp {amountDue.toLocaleString('id-ID')}</span>
                  </div>
                </>
              )}
            </div>

            {/* Payment Info details (strict alignment & spacing) */}
            <div className="border-t border-zinc-900 border-dotted mt-2 pt-1.5 space-y-1 text-[8.5px] font-mono text-zinc-700">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-1">
                  <Wallet className="w-2.5 h-2.5 text-zinc-800" />
                  <span>{paymentLabel}</span>
                </div>
                <span className="font-medium text-zinc-900">Rp {cashPaid.toLocaleString('id-ID')}</span>
              </div>
              {paymentMethod === 'Cash' && !isReprint && (
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-1">
                  <RotateCcw className="w-2.5 h-2.5 text-zinc-800" />
                  <span>Kembalian (Change)</span>
                </div>
                <span className="font-bold text-zinc-950">Rp {changeAmount.toLocaleString('id-ID')}</span>
              </div>
              )}
            </div>

            {/* Footer Branding & Greetings */}
            <div className="border-t border-zinc-900 border-dotted mt-3 pt-2 text-center text-[7.5px] text-zinc-650 space-y-1.5">
              <div className="flex flex-col items-center">
                <p className="font-serif italic text-[10px] font-bold text-zinc-900 leading-none">Terima Kasih</p>
                <p className="text-[8px] font-semibold text-zinc-700 leading-tight">Atas Kunjungan Anda!</p>
                <Heart className="w-2 h-2 text-zinc-900 fill-zinc-900 mt-0.5" />
              </div>
              <div className="text-[7.5px] leading-tight space-y-0.5 pt-0.5 border-t border-zinc-200 border-dotted font-serif">
                <p className="font-medium text-zinc-800">{SHOP_PROFILE.footerNote}</p>
              </div>
              
            </div>

          </div>
        </div>

        {/* Buttons & Input */}
        <div className="mt-6 flex flex-col gap-2 no-print font-sans">
          {/* Uang Diterima Input for Cash payment */}
          {paymentMethod === 'Cash' && !isReprint && (
            <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-3 space-y-2 text-left">
              <label className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 block">Jumlah Uang Diterima (Cash):</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-400">Rp</span>
                <input
                  type="number"
                  value={customCashPaid}
                  onChange={(e) => setCustomCashPaid(e.target.value)}
                  placeholder={amountDue.toString()}
                  className="w-full text-xs py-2 pl-8 pr-3 rounded-xl border border-zinc-200 bg-white focus:outline-none focus:border-secondary text-zinc-900 font-bold shadow-[0_2px_6px_rgba(0,0,0,0.02)]"
                />
              </div>
              <div className="flex gap-1.5 pt-0.5">
                {[amountDue, Math.ceil(amountDue / 50000) * 50000, Math.ceil(amountDue / 100000) * 100000].filter((val, i, self) => self.indexOf(val) === i).map((suggestedVal) => (
                  <button
                    key={suggestedVal}
                    onClick={() => setCustomCashPaid(suggestedVal.toString())}
                    className="px-2.5 py-1 text-[9px] font-bold bg-white border border-zinc-200 text-zinc-700 rounded-lg hover:border-secondary hover:text-secondary transition-colors"
                  >
                    Rp {suggestedVal.toLocaleString('id-ID')}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            onClick={() => window.print()}
            className="w-full bg-secondary text-white font-bold uppercase tracking-wider text-xs py-3 rounded-xl hover:bg-primary shadow-premium-sm cursor-pointer flex justify-center items-center gap-2 transition-all duration-150"
          >
            <FileText className="w-4 h-4" />
            Cetak Struk Thermal
          </button>

          {canSendWhatsApp && (
            isWaFormOpen ? (
              <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-3 space-y-2 text-left" data-testid="receipt-wa-form">
                <label htmlFor="receipt-wa-phone" className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 block">
                  Nomor WhatsApp Pelanggan
                </label>
                <div className="flex gap-2">
                  <input
                    id="receipt-wa-phone"
                    type="tel"
                    inputMode="tel"
                    autoFocus
                    value={waPhone}
                    onChange={(e) => { setWaPhone(e.target.value); setWaError(''); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleSendWhatsApp(); }}
                    placeholder="08xxxxxxxxxx"
                    className="flex-1 min-w-0 min-h-12 text-xs px-3 rounded-xl border border-zinc-200 bg-white focus:outline-none focus:border-secondary text-zinc-900 font-bold"
                  />
                  <button
                    onClick={handleSendWhatsApp}
                    data-testid="receipt-wa-send"
                    className="min-h-12 px-4 bg-secondary text-white font-bold uppercase tracking-wider text-[10px] rounded-xl hover:bg-primary cursor-pointer flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Buka WA
                  </button>
                </div>
                {waError && <p className="text-[10px] font-semibold text-red-600" role="alert">{waError}</p>}
              </div>
            ) : (
              <button
                onClick={() => setIsWaFormOpen(true)}
                data-testid="receipt-wa-open"
                className="w-full min-h-12 bg-white border border-line text-primary font-bold uppercase tracking-wider text-xs py-3 rounded-xl hover:bg-tint shadow-premium-sm cursor-pointer flex justify-center items-center gap-2 transition-all duration-150"
              >
                <MessageCircle className="w-4 h-4" />
                Kirim Struk WA
              </button>
            )
          )}

          <button
            onClick={onClose}
            className="w-full bg-line text-primary font-bold uppercase tracking-wider text-xs py-3 rounded-xl hover:bg-accent/40 shadow-premium-sm cursor-pointer transition-all duration-150"
          >
            {isReprint ? 'Tutup' : <>Tutup &amp; Mulai Transaksi Baru</>}
          </button>

          {!isReprint && transactionId && onVoided && (
            <VoidWithPinForm transactionId={transactionId} isOnline={isOnline} onVoided={onVoided} />
          )}
        </div>

      </div>
    </div>,
    document.body,
  );
}
