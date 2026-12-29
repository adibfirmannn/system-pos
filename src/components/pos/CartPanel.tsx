import React from 'react';
import { Trash2, FileText, AlertCircle, CloudOff, Camera, CheckCircle, Info, ShoppingBag, Loader2, UserRound } from 'lucide-react';
import { CartItem, Customer, Discount, Barber } from '../../types';
import { cartLineKey } from '../../utils/cartLines';
import PaymentSelector from './PaymentSelector';

interface CartPanelProps {
  cart: CartItem[];
  removeFromCart: (lineKey: string) => void;
  barbers: Barber[];
  setLineBarber: (lineKey: string, barberId: string | null) => void;
  linesWithoutBarber: number;
  subtotal: number;
  discountAmount: number;
  activeDiscount: Discount | null;
  grandTotal: number;
  activeCustomer: Customer;
  selectedCustomerId: string;
  setSelectedCustomerId: (id: string) => void;
  customers: Customer[];
  CHECKOUT_V2_ENABLED: boolean;
  isCheckoutDisabled: boolean;
  isProcessing?: boolean;
  hasPendingClose: boolean;
  requiresOfflineVerification: boolean;
  offlineVerificationMode: 'sender' | 'photo';
  setOfflineVerificationMode: (mode: 'sender' | 'photo') => void;
  senderName: string;
  setSenderName: (name: string) => void;
  compressedImageMeta: { originalSizeKB: number; sizeKB: number; base64: string } | null;
  isCompressing: boolean;
  triggerFileSelect: () => void;
  handleCheckout: () => void;
  paymentMethod: 'Cash' | 'QRIS' | 'Bank Transfer';
  setPaymentMethod: (method: 'Cash' | 'QRIS' | 'Bank Transfer') => void;
  isOnline: boolean;
  /** Di bottom sheet HP: panel setinggi isinya, yang digulir sheet-nya (bukan daftar item). */
  inSheet?: boolean;
  /** Tip kapster (opsional), di luar total nota */
  tipInput?: string;
  setTipInput?: (value: string) => void;
  tipAmount?: number;
  tipBarberOptions?: Barber[];
  tipBarberId?: string | null;
  setTipBarberId?: (id: string) => void;
}

// Nominal tip yang paling sering, supaya kasir cukup sekali tap
const TIP_PRESETS = [5000, 10000, 20000];

export default function CartPanel({
  cart,
  removeFromCart,
  barbers,
  setLineBarber,
  linesWithoutBarber,
  subtotal,
  discountAmount,
  activeDiscount,
  grandTotal,
  activeCustomer,
  selectedCustomerId,
  setSelectedCustomerId,
  customers,
  CHECKOUT_V2_ENABLED,
  isCheckoutDisabled,
  isProcessing = false,
  hasPendingClose,
  requiresOfflineVerification,
  offlineVerificationMode,
  setOfflineVerificationMode,
  senderName,
  setSenderName,
  compressedImageMeta,
  isCompressing,
  triggerFileSelect,
  handleCheckout,
  paymentMethod,
  setPaymentMethod,
  isOnline,
  inSheet = false,
  tipInput = '',
  setTipInput,
  tipAmount = 0,
  tipBarberOptions = [],
  tipBarberId = null,
  setTipBarberId,
}: CartPanelProps) {
  // Asal nominal tip: tombol cepat atau ketik sendiri (ketik "5000" tidak boleh menyalakan tombol 5.000 lalu mengosongkan input)
  const [tipSource, setTipSource] = React.useState<'preset' | 'custom'>('preset');
  const isPresetTip = tipSource === 'preset' && TIP_PRESETS.includes(tipAmount);

  // Get dynamic loyalty tier badge classes
  const getTierGradient = (tier: string) => {
    switch (tier) {
      case 'Platinum':
        return 'from-slate-200 to-zinc-400 text-zinc-900 border border-zinc-300';
      case 'Gold':
        return 'from-amber-200 to-yellow-400 text-amber-950 border border-amber-300';
      case 'Silver':
      default:
        return 'from-rose-100 to-zinc-300 text-rose-950 border border-rose-200';
    }
  };

  return (
    <aside className={`w-full flex-shrink-0 flex flex-col ${inSheet ? '' : 'h-full lg:h-[calc(100vh-140px)]'} bg-white border border-line rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.08)] overflow-hidden font-sans`}>
      
      {/* Isi keranjang bergulir sebagai satu kesatuan; tombol checkout tetap di bawah.
          (Dulu hanya daftar item yang bergulir, jadi item terjepit saat bagian tip/pembayaran memanjang.) */}
      <div className={inSheet ? '' : 'flex-1 min-h-0 overflow-y-auto flex flex-col'} data-testid="cart-scroll">
      {/* Customer Header Selector */}
      <div className="p-4 border-b border-line bg-white space-y-3">
        {CHECKOUT_V2_ENABLED ? (
          <div className="p-3 bg-tint border border-line rounded-xl flex items-start gap-2.5">
            <Info className="w-4 h-4 text-secondary mt-0.5 flex-shrink-0" />
            <span className="text-[10px] font-semibold text-primary leading-relaxed">
              Checkout Cepat Aktif — Data pelanggan dapat ditambahkan setelah transaksi selesai.
            </span>
          </div>
        ) : (
          <div className="flex justify-between items-center">
            <div className="min-w-0 flex-1">
              <label htmlFor="cart-customer" className="block text-[10px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">Pelanggan</label>
              <div>
                <select
                  id="cart-customer"
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full h-12 text-sm font-bold bg-tint px-3 rounded-xl border border-line text-primary focus:outline-none focus:border-secondary cursor-pointer truncate"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <span className={`mt-1.5 inline-block text-[9px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider bg-gradient-to-r ${getTierGradient(activeCustomer.tier)}`}>
                💎 {activeCustomer.tier} MEMBER
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Cart Items List */}
      <div className={`${inSheet ? '' : 'grow'} p-5 flex flex-col gap-4`}>
        {cart.length > 0 ? (
          cart.map((item) => {
            const lineKey = cartLineKey(item);
            return (
            <div key={lineKey} className="flex justify-between items-start border-b border-line/70 pb-3">
              <div className="flex-1 min-w-0 pr-2">
                <h4 className="text-xs font-bold text-gray-800 truncate leading-normal">{item.treatment.nama_layanan}</h4>
                <p className="text-[10px] text-gray-400 mt-1 font-semibold">
                  {item.quantity} x Rp {item.treatment.harga_jual.toLocaleString('id-ID')}
                </p>
                {item.treatment.jenis === 'Produk' ? (
                  <p className="mt-1.5 text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Produk ritel</p>
                ) : (
                <label className="mt-2 flex items-center gap-2">
                  <UserRound className={`w-4 h-4 flex-shrink-0 ${item.barberId ? 'text-secondary' : 'text-[#C85C5C]'}`} />
                  <span className="sr-only">Kapster untuk {item.treatment.nama_layanan}</span>
                  <select
                    value={item.barberId ?? ''}
                    onChange={(e) => setLineBarber(lineKey, e.target.value || null)}
                    data-testid="cart-line-barber"
                    className={`w-full h-12 px-3 rounded-xl border text-xs font-semibold bg-white cursor-pointer focus:outline-none focus:border-secondary ${
                      item.barberId ? 'border-line text-primary' : 'border-[#C85C5C]/60 text-[#C85C5C]'
                    }`}
                  >
                    <option value="">Pilih kapster...</option>
                    {barbers.map((b) => (
                      <option key={b.id} value={b.id}>{b.nama}</option>
                    ))}
                  </select>
                </label>
                )}
              </div>
              <div className="text-right flex flex-col items-end flex-shrink-0 ml-2">
                <span className="text-xs font-bold text-primary font-mono whitespace-nowrap">
                  Rp {(item.treatment.harga_jual * item.quantity).toLocaleString('id-ID')}
                </span>
                <button
                  onClick={() => removeFromCart(lineKey)}
                  aria-label={`Kurangi ${item.treatment.nama_layanan}`}
                  className="w-12 h-12 -mr-3 mt-1 flex items-center justify-center text-red-400 opacity-70 hover:opacity-100 transition-opacity hover:bg-rose-50 rounded-xl cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            );
          })
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3.5">
            <div className="w-12 h-12 rounded-2xl bg-tint flex items-center justify-center text-secondary animate-pulse">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="max-w-[200px]">
              <span className="font-bold text-primary block text-xs">Keranjang Kosong</span>
              <span className="text-[10px] text-gray-400 font-medium block mt-1 leading-relaxed">
                Pilih layanan dari katalog untuk menambah ke keranjang.
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Pricing Summary */}
      <div className="p-4 bg-tint-soft border-t border-line space-y-2 text-xs font-semibold">
        <div className="flex justify-between items-center gap-2">
          <span className="text-gray-400 font-normal truncate">Subtotal</span>
          <span className="font-bold font-mono text-gray-700 whitespace-nowrap text-right flex-shrink-0">
            Rp {subtotal.toLocaleString('id-ID')}
          </span>
        </div>
        {discountAmount > 0 && activeDiscount && (
          <div className="flex justify-between items-center text-green-600 gap-2">
            <span className="font-normal truncate">
              Diskon ({activeDiscount.nama})
            </span>
            <span className="font-bold font-mono whitespace-nowrap text-right flex-shrink-0">
              - Rp {discountAmount.toLocaleString('id-ID')}
            </span>
          </div>
        )}
        <div className="pt-2.5 border-t border-line flex justify-between items-center gap-2">
          <span className="text-sm font-extrabold text-primary truncate">Grand Total</span>
          <span className="text-sm font-extrabold text-primary font-mono whitespace-nowrap text-right flex-shrink-0">
            Rp {grandTotal.toLocaleString('id-ID')}
          </span>
        </div>

        {/* Tip kapster: tidak masuk total nota/omset, dicatat terpisah untuk kapster */}
        {setTipInput && cart.length > 0 && (
          <div className="pt-3 border-t border-line space-y-2.5" data-testid="cart-tip">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-gray-600 font-bold truncate">Tip kapster</span>
              <span className="text-[10px] text-gray-400 font-medium whitespace-nowrap">Opsional</span>
            </div>
            <div className="grid grid-cols-4 gap-2" role="group" aria-label="Pilih nominal tip">
              {TIP_PRESETS.map((amount) => {
                const isActive = isPresetTip && tipAmount === amount;
                return (
                  <button
                    key={amount}
                    type="button"
                    aria-pressed={isActive}
                    data-testid={`cart-tip-preset-${amount}`}
                    onClick={() => {
                      setTipSource('preset');
                      setTipInput(isActive ? '' : String(amount));
                    }}
                    className={`min-h-12 rounded-xl border text-[11px] font-bold font-mono cursor-pointer transition-colors ${
                      isActive ? 'bg-secondary text-white border-secondary' : 'bg-white text-ink-soft border-line hover:bg-tint'
                    }`}
                  >
                    {amount.toLocaleString('id-ID')}
                  </button>
                );
              })}
              <div className="relative">
                <label htmlFor="cart-tip-input" className="sr-only">Nominal tip lain</label>
                <input
                  id="cart-tip-input"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={isPresetTip ? '' : tipInput}
                  onChange={(e) => {
                    setTipSource('custom');
                    setTipInput(e.target.value);
                  }}
                  placeholder="Lainnya"
                  className={`w-full h-full min-h-12 rounded-xl border px-1 text-[11px] font-bold font-mono text-center placeholder:font-sans placeholder:font-semibold placeholder:text-gray-400 focus:outline-none focus:border-muted [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
                    tipAmount > 0 && !isPresetTip ? 'bg-white border-secondary text-primary' : 'bg-white border-line text-ink-soft'
                  }`}
                />
              </div>
            </div>
            {tipAmount > 0 && (
              <>
                {tipBarberOptions.length > 1 ? (
                  <div className="space-y-1.5">
                    <span className="text-[11px] text-gray-500 font-semibold">Untuk kapster:</span>
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Kapster penerima tip">
                      {tipBarberOptions.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          role="radio"
                          aria-checked={tipBarberId === b.id}
                          onClick={() => setTipBarberId?.(b.id)}
                          className={`min-h-12 px-4 rounded-xl border text-[11px] font-bold cursor-pointer transition-colors ${
                            tipBarberId === b.id ? 'bg-secondary text-white border-secondary' : 'bg-white text-ink-soft border-line hover:bg-tint'
                          }`}
                        >
                          {b.nama}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : tipBarberOptions.length === 1 ? (
                  <p className="text-[11px] text-gray-500 font-medium">
                    Untuk kapster <span className="font-bold text-primary">{tipBarberOptions[0].nama}</span>
                  </p>
                ) : null}
                {!tipBarberId && (
                  <p className="text-[11px] text-[#C85C5C] font-semibold" role="alert">Pilih kapster penerima tip.</p>
                )}
                <div className="flex justify-between items-center gap-2 bg-white border border-line rounded-xl px-3 py-2.5 text-primary">
                  <span className="text-sm font-extrabold truncate">Dibayar pelanggan</span>
                  <span className="text-sm font-extrabold font-mono whitespace-nowrap" data-testid="cart-amount-due">
                    Rp {(grandTotal + tipAmount).toLocaleString('id-ID')}
                  </span>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Payment Selection */}
      <PaymentSelector
        paymentMethod={paymentMethod}
        setPaymentMethod={setPaymentMethod}
      />

      {/* Offline Verification */}
      {requiresOfflineVerification && (
        <div className="border-t border-line bg-white">
          <div className="flex items-center gap-2 px-4 py-2 bg-tint border-b border-line">
            <CloudOff className="w-3.5 h-3.5 text-[#C85C5C] flex-shrink-0" />
            <p className="text-[10px] font-bold text-[#C85C5C] leading-tight">
              Mode Offline Aktif — Verifikasi pembayaran diperlukan.
            </p>
          </div>

          {/* Verification Option Toggles */}
          <div className="flex border-b border-line bg-tint">
            <button
              type="button"
              onClick={() => setOfflineVerificationMode('sender')}
              className={`flex-1 py-2 text-[9px] font-bold uppercase tracking-wider text-center border-b-2 transition-all cursor-pointer ${
                offlineVerificationMode === 'sender'
                  ? 'border-[#C5A880] text-ink-soft bg-white'
                  : 'border-transparent text-zinc-500 hover:bg-white/40'
              }`}
            >
              Opsi A: Nama Pengirim
            </button>
            <button
              type="button"
              onClick={() => setOfflineVerificationMode('photo')}
              className={`flex-1 py-2 text-[9px] font-bold uppercase tracking-wider text-center border-b-2 transition-all cursor-pointer ${
                offlineVerificationMode === 'photo'
                  ? 'border-[#C5A880] text-ink-soft bg-white'
                  : 'border-transparent text-zinc-500 hover:bg-white/40'
              }`}
            >
              Opsi B: Bukti Transfer
            </button>
          </div>

          <div className="p-4">
            {offlineVerificationMode === 'sender' ? (
              <div className="space-y-1.5">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                  Nama Pengirim Rekening
                </label>
                <input
                  type="text"
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  className={`w-full bg-tint border rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:border-muted transition-all text-ink-soft ${
                    senderName.trim().length === 0 ? 'border-[#C85C5C]/50' : 'border-line'
                  }`}
                  placeholder="Contoh: BCA Dian / Atas Nama Budi..."
                />
                {senderName.trim().length === 0 && (
                  <p className="text-[10px] text-[#C85C5C] font-semibold flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> Wajib diisi untuk verifikasi offline.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  onClick={triggerFileSelect}
                  className="border-2 border-dashed border-line rounded-xl p-4 text-center cursor-pointer hover:bg-tint/50 transition-all flex flex-col items-center justify-center gap-1.5 h-24"
                >
                  {isCompressing ? (
                    <div className="space-y-1 text-center animate-pulse">
                      <span className="text-[10px] font-bold text-ink-soft">OPTIMIZING IMAGE...</span>
                    </div>
                  ) : compressedImageMeta ? (
                    <div className="flex items-center gap-2 text-left w-full">
                      <div className="w-10 h-10 rounded border border-line bg-slate-100 flex-shrink-0 overflow-hidden">
                        <img src={compressedImageMeta.base64} alt="Compressed preview" className="object-cover w-full h-full" referrerPolicy="no-referrer" />
                      </div>
                      <div className="flex-1 min-w-0 text-[10px]">
                        <span className="font-bold text-ink-soft truncate block">receipt_800x600.jpg</span>
                        <div className="flex gap-2 text-[9px] text-zinc-400 mt-0.5">
                          <span className="line-through">{(compressedImageMeta.originalSizeKB / 1024).toFixed(1)}MB</span>
                          <span className="text-[#4F8A6B] font-bold">{compressedImageMeta.sizeKB}KB</span>
                        </div>
                      </div>
                      <div className="bg-tint text-[#4F8A6B] border border-line px-2 py-0.5 rounded text-[8px] font-bold">
                        &lt;150KB
                      </div>
                    </div>
                  ) : (
                    <>
                      <Camera className="w-5 h-5 text-muted" />
                      <span className="text-xs font-semibold text-ink-soft">Ambil / Unggah Foto Struk</span>
                      <span className="text-[9px] text-zinc-400">Max 800x600px, Auto-kompresi</span>
                    </>
                  )}
                </div>

                {!compressedImageMeta && !isCompressing && (
                  <p className="text-[10px] text-[#C85C5C] font-semibold flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> Foto bukti transfer wajib diunggah.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cash Offline Notice */}
      {!isOnline && paymentMethod === 'Cash' && (
        <div className="border-t border-line px-4 py-2.5 bg-emerald-50/50 flex items-center gap-2">
          <CheckCircle className="w-3.5 h-3.5 text-[#4F8A6B] flex-shrink-0" />
          <p className="text-[10px] font-semibold text-[#4F8A6B]">
            Tunai (Cash) offline tidak membutuhkan verifikasi. Transaksi disimpan ke antrean lokal.
          </p>
        </div>
      )}

      </div>

      {/* Checkout Execution Button */}
      <div className="p-4 pt-3 bg-white border-t border-line flex-shrink-0">
        <button
          onClick={handleCheckout}
          disabled={isCheckoutDisabled}
          id="checkout-btn"
          className={`w-full min-h-12 py-3.5 rounded-full font-bold uppercase tracking-wider text-xs transition-all flex items-center justify-center gap-2 cursor-pointer ${
            isCheckoutDisabled
              ? 'bg-gray-100 text-gray-300 border border-gray-200 cursor-not-allowed opacity-50 shadow-none'
              : 'bg-secondary text-white hover:bg-primary shadow-[0_4px_20px_rgba(0,0,0,0.35)] hover:shadow-[0_6px_28px_rgba(0,0,0,0.45)] hover:-translate-y-0.5 active:translate-y-0'
          }`}
        >
          {isProcessing ? (
            <>
              <Loader2 className="w-4 h-4 flex-shrink-0 animate-spin" />
              Memproses...
            </>
          ) : (
            <>
              <FileText className="w-4 h-4 flex-shrink-0" />
              Checkout &amp; Print Struk
            </>
          )}
        </button>
        {hasPendingClose ? (
          <p className="text-center text-[10px] text-[#C85C5C] font-bold uppercase tracking-wide mt-2 flex items-center justify-center gap-1">
            <AlertCircle className="w-3.5 h-3.5 text-[#C85C5C]" />
            Shift closed pending offline flush.
          </p>
        ) : cart.length > 0 && barbers.length === 0 ? (
          <p className="text-center text-[10px] text-[#C85C5C] font-bold uppercase tracking-wide mt-2">
            Belum ada kapster aktif. Tambahkan di menu Staf &amp; Kapster.
          </p>
        ) : linesWithoutBarber > 0 && !isProcessing ? (
          <p className="text-center text-[10px] text-[#C85C5C] font-bold uppercase tracking-wide mt-2">
            Pilih kapster untuk setiap layanan ({linesWithoutBarber} belum).
          </p>
        ) : isCheckoutDisabled && cart.length > 0 && !isProcessing ? (
          <p className="text-center text-[10px] text-[#C85C5C] font-bold uppercase tracking-wide mt-2">
            Isi verifikasi pembayaran offline.
          </p>
        ) : null}
      </div>

    </aside>
  );
}
