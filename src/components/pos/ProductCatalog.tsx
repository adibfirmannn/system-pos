import React from 'react';
import { Search, Plus, ShoppingBag, Lock, History, Receipt } from 'lucide-react';
import { Treatment, CartItem } from '../../types';

interface ProductCatalogProps {
  filteredTreatments: Treatment[];
  cart: CartItem[];
  addToCart: (treatment: Treatment) => void;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  onOpenCloseShift: () => void;
  onOpenHistory: () => void;
  /** Buka catatan tip kapster dan kas keluar shift aktif. */
  onOpenCashMovements: () => void;
}

export default function ProductCatalog({
  filteredTreatments,
  cart,
  addToCart,
  searchTerm,
  setSearchTerm,
  onOpenCloseShift,
  onOpenHistory,
  onOpenCashMovements
}: ProductCatalogProps) {
  // Group by category for cleaner browsing
  const categories = Array.from(new Set(filteredTreatments.map(t => t.kategori)));

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-y-auto pr-1 font-sans">
      
      {/* Search Input */}
      <div className="relative mb-5">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-accent w-4 h-4" />
        <input
          type="text"
          placeholder="Cari layanan atau kategori di katalog..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full h-12 bg-white border border-line rounded-full py-3 pl-11 pr-4 text-xs font-semibold text-gray-700 placeholder-gray-300 focus:outline-none focus:border-secondary focus:ring-2 focus:ring-[rgba(0,0,0,0.10)] shadow-[0_2px_8px_rgba(0,0,0,0.06)] transition-all duration-150"
        />
      </div>

      <div className="space-y-4">
        {/* Catalog Header */}
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-primary flex items-center gap-2 relative">
              <ShoppingBag className="w-4 h-4 text-secondary" />
              Layanan &amp; Produk
              <span className="absolute text-[0.1px] opacity-1 text-transparent select-none pointer-events-none" style={{ fontSize: '0.1px', color: 'transparent' }}>Select Treatment Catalog</span>
            </h2>
            <p className="text-[10px] text-gray-400 font-medium mt-0.5">Pilih layanan atau produk untuk dimasukkan ke keranjang.</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 whitespace-nowrap">
          <button
            onClick={onOpenHistory}
            data-testid="pos-history-button"
            className="bg-white text-primary border border-line hover:bg-tint font-bold px-4 min-h-12 rounded-full text-[10px] uppercase tracking-wider transition-all duration-200 flex items-center gap-1.5 cursor-pointer shadow-[0_2px_8px_rgba(0,0,0,0.06)]"
          >
            <History className="w-3.5 h-3.5" />
            Riwayat
          </button>
          <button
            onClick={onOpenCashMovements}
            data-testid="pos-cash-movements-button"
            className="bg-white text-primary border border-line hover:bg-tint font-bold px-4 min-h-12 rounded-full text-[10px] uppercase tracking-wider transition-all duration-200 flex items-center gap-1.5 cursor-pointer shadow-[0_2px_8px_rgba(0,0,0,0.06)]"
          >
            <Receipt className="w-3.5 h-3.5" />
            Kas Keluar
          </button>
          <button
            onClick={onOpenCloseShift}
            className="min-h-12 bg-tint text-primary border border-line hover:bg-secondary hover:text-white hover:border-secondary font-bold px-4 py-2 rounded-full text-[10px] uppercase tracking-wider transition-all duration-200 flex items-center gap-1.5 cursor-pointer shadow-[0_2px_8px_rgba(0,0,0,0.06)]"
          >
            <Lock className="w-3.5 h-3.5" />
            Tutup Shift
          </button>
          </div>
        </div>

        {/* Treatments Grid */}
        {filteredTreatments.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 bg-white border border-line rounded-2xl shadow-[0_2px_8px_rgba(0,0,0,0.06)] space-y-4 min-h-[300px] mt-2">
            <div className="w-12 h-12 rounded-2xl bg-tint flex items-center justify-center text-secondary">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="text-center max-w-xs space-y-1">
              <h3 className="text-xs font-bold text-primary">Layanan Tidak Ditemukan</h3>
              <p className="text-[10px] text-gray-400 leading-relaxed font-medium">
                Tidak ada layanan yang cocok dengan pencarian "{searchTerm}". Coba gunakan kata kunci lainnya.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 pt-2">
            {filteredTreatments.map((treatment) => {
              const inCart = cart.find((item) => item.treatment.id === treatment.id);
              const monogram = treatment.nama_layanan
                .split(' ')
                .map(word => word[0])
                .slice(0, 2)
                .join('')
                .toUpperCase();

              return (
                <div
                  key={treatment.id}
                  onClick={() => {
                    if (treatment.availableOffline) {
                      addToCart(treatment);
                    }
                  }}
                  className={`relative bg-white border rounded-2xl p-4 flex flex-col justify-between h-40 transition-all duration-200 ${
                    treatment.availableOffline
                      ? 'border-line hover:shadow-[0_8px_24px_rgba(0,0,0,0.12)] hover:border-accent hover:-translate-y-0.5 cursor-pointer shadow-[0_2px_8px_rgba(0,0,0,0.06)]'
                      : 'border-line/50 select-none opacity-70 shadow-none'
                  }`}
                >
                  <div className={treatment.availableOffline ? '' : 'opacity-40'}>
                    <div className="flex justify-between items-start mb-3">
                      <div className="w-8 h-8 rounded-xl bg-tint text-secondary flex items-center justify-center font-mono font-bold text-xs">
                        {monogram}
                      </div>
                      <span className="text-[9px] font-bold text-primary uppercase tracking-wider bg-tint px-2 py-0.5 rounded-full">
                        {treatment.kategori}
                      </span>
                    </div>
                    
                    <h3 className="text-xs font-bold text-gray-800 line-clamp-1">{treatment.nama_layanan}</h3>
                    {treatment.jenis === 'Produk' ? (
                      // Stok tetap boleh dijual walau habis (data bisa tertinggal saat offline); cukup diberi tanda
                      <p
                        className={`text-[10px] mt-1 font-bold ${
                          (treatment.stok ?? 0) <= 0
                            ? 'text-rose-600'
                            : (treatment.stok ?? 0) <= (treatment.stok_minimum ?? 0) ? 'text-amber-700' : 'text-gray-400'
                        }`}
                        data-testid="pos-product-stock"
                      >
                        {(treatment.stok ?? 0) <= 0 ? `Stok habis (${treatment.stok ?? 0})` : `Stok ${treatment.stok}`}
                      </p>
                    ) : (
                      <p className="text-[10px] text-gray-400 line-clamp-2 mt-1 leading-normal font-medium">{treatment.description}</p>
                    )}
                  </div>

                  <div className={`flex items-center justify-between mt-auto pt-2 ${treatment.availableOffline ? '' : 'opacity-40'}`}>
                    <span className="text-xs font-extrabold text-primary font-mono">
                      Rp {treatment.harga_jual.toLocaleString('id-ID')}
                    </span>
                    
                    {treatment.availableOffline ? (
                      <button
                        onClick={(e) => { e.stopPropagation(); addToCart(treatment); }}
                        className={`min-w-[32px] min-h-[32px] rounded-full flex items-center justify-center transition-all duration-150 cursor-pointer font-bold text-xs ${
                          inCart
                            ? 'bg-secondary text-white shadow-[0_4px_12px_rgba(0,0,0,0.35)]'
                            : 'bg-tint border border-line text-secondary hover:bg-secondary hover:text-white hover:border-secondary hover:shadow-[0_4px_12px_rgba(0,0,0,0.30)]'
                        }`}
                      >
                        {inCart ? (
                          <span>+{inCart.quantity}</span>
                        ) : (
                          <Plus className="w-3.5 h-3.5" />
                        )}
                      </button>
                    ) : <div className="min-h-[32px]" />}
                  </div>

                  {!treatment.availableOffline && (
                    <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] flex items-center justify-center rounded-2xl p-2 z-10">
                      <div className="bg-tint px-3 py-1.5 rounded-full border border-line">
                        <span className="text-[9px] font-bold text-secondary uppercase tracking-widest leading-none">Offline Terkunci</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
