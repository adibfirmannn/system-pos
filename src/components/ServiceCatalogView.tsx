import React, { useState, useMemo } from 'react';
import { 
  Plus, 
  Search, 
  Trash2, 
  Edit, 
  X, 
  Info, 
  AlertCircle,
  Scissors,
  Bookmark,
  Sparkles,
  Wifi,
  Clock,
  Package,
  PackagePlus,
  Tags,
  History
} from 'lucide-react';
import { Treatment, StockMovementInput } from '../types';
import { useServiceCategories } from '../hooks/useServiceCategories';
import CategoryManagerDialog from './CategoryManagerDialog';

interface ServiceCatalogViewProps {
  treatments: Treatment[];
  onAddTreatment: (treatment: Treatment) => Promise<void> | void;
  onUpdateTreatment: (treatment: Treatment) => Promise<void> | void;
  onDeleteTreatment: (id: string) => Promise<void> | void;
  onStockMovement: (movement: StockMovementInput) => Promise<void>;
  /** Kategori diganti nama: ikut ganti kategori layanan di daftar lokal. */
  onCategoryRenamed: (oldName: string, newName: string) => void | Promise<void>;
  /** Ada perubahan kategori masuk antrean offline. */
  onQueueChanged: () => void;
  isOnline: boolean;
  /** Buka halaman Riwayat Stok untuk produk ini. */
  onOpenStockHistory: (productId: string) => void;
  userRole?: string;
}

const PRODUCT_CATEGORY = 'Produk Ritel';

/** Stok produk di bawah atau sama dengan batas minimum. */
export const isLowStock = (t: Treatment) =>
  t.jenis === 'Produk' && (t.stok ?? 0) <= (t.stok_minimum ?? 0);

type FormState = {
  jenis: 'Jasa' | 'Produk';
  nama_layanan: string;
  kategori: string;
  harga_jual: number | '';
  duration: number | '';
  description: string;
  stok_awal: number | '';
  stok_minimum: number | '';
};

const EMPTY_FORM: FormState = {
  jenis: 'Jasa',
  nama_layanan: '',
  kategori: '',
  harga_jual: '',
  duration: 60,
  description: '',
  stok_awal: 0,
  stok_minimum: 0
};

export default function ServiceCatalogView({ treatments, onAddTreatment, onUpdateTreatment, onDeleteTreatment, onStockMovement, onCategoryRenamed, onQueueChanged, isOnline, onOpenStockHistory, userRole }: ServiceCatalogViewProps) {
  // Bagian katalog: layanan jasa atau produk ritel (tampilan terpisah)
  const [section, setSection] = useState<'Jasa' | 'Produk'>('Jasa');
  const [activeCategory, setActiveCategory] = useState('Semua');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // null = mode tambah, berisi id = mode edit
  const [editingId, setEditingId] = useState<string | null>(null);
  // Layanan yang menunggu konfirmasi dinonaktifkan (dialog)
  const [deleteTarget, setDeleteTarget] = useState<Treatment | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await onDeleteTreatment(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  // Form states
  const [formData, setFormData] = useState<FormState>(EMPTY_FORM);
  const isProductForm = formData.jenis === 'Produk';

  // Dialog atur stok produk
  const [stockTarget, setStockTarget] = useState<Treatment | null>(null);
  const [stockMode, setStockMode] = useState<'Restock' | 'Adjustment'>('Restock');
  const [stockQty, setStockQty] = useState<number | ''>('');
  const [stockNote, setStockNote] = useState('');
  const [stockSaving, setStockSaving] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  // Tambah/edit/nonaktifkan layanan, kategori, dan stok hanya Owner (RLS juga hanya mengizinkan Owner).
  // Kasir tetap bisa melihat harga, stok, dan riwayat stok.
  const canManageCatalog = userRole === 'Owner/Manager';

  // Kategori jasa dari tabel service_categories. Belum pernah dimuat (offline pertama kali)
  // -> pakai kategori yang ada di layanan.
  const categoryState = useServiceCategories(isOnline, onCategoryRenamed, onQueueChanged);
  const [isCategoryDialogOpen, setIsCategoryDialogOpen] = useState(false);
  const categoryNames = useMemo(() => {
    if (categoryState.hasData) return categoryState.categories.map(c => c.nama);
    return Array.from(new Set(treatments.filter(t => t.jenis !== 'Produk').map(t => t.kategori))).sort();
  }, [categoryState.hasData, categoryState.categories, treatments]);
  // Tab kategori hanya untuk bagian layanan
  const categories = ['Semua', ...categoryNames];
  // Kategori layanan yang sedang diedit tetap muncul walau sudah tidak ada di daftar
  const formCategoryOptions = formData.kategori && !categoryNames.includes(formData.kategori)
    ? [formData.kategori, ...categoryNames]
    : categoryNames;
  const visibleCategory = categories.includes(activeCategory) ? activeCategory : 'Semua';
  const lowStockProducts = useMemo(() => treatments.filter(isLowStock), [treatments]);

  // Handle inputs
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: ['harga_jual', 'duration', 'stok_awal', 'stok_minimum'].includes(name)
        ? (value === '' ? '' : Number(value)) 
        : value
    }));
  };

  // Check validation error
  const isPriceInvalid = formData.harga_jual === '' || Number(formData.harga_jual) <= 0;
  const showPriceError = formData.harga_jual !== '' && Number(formData.harga_jual) <= 0;
  // Durasi hanya untuk jasa
  const isDurationInvalid = !isProductForm && (formData.duration === '' || Number(formData.duration) <= 0);
  const showDurationError = !isProductForm && formData.duration !== '' && Number(formData.duration) <= 0;
  const isStockInvalid = isProductForm && (
    Number(formData.stok_minimum || 0) < 0 || Number(formData.stok_awal || 0) < 0
  );
  const isCategoryMissing = !isProductForm && !formData.kategori;
  const isFormInvalid = isPriceInvalid || isDurationInvalid || isStockInvalid || isCategoryMissing;

  // Search & Filter Memo
  const filteredTreatments = useMemo(() => {
    return treatments.filter(t => {
      const matchesSearch = t.nama_layanan.toLowerCase().includes(searchTerm.toLowerCase()) || 
                            t.kategori.toLowerCase().includes(searchTerm.toLowerCase());
      const isProduct = t.jenis === 'Produk';
      const matchesSection = section === 'Produk' ? isProduct : !isProduct;
      const matchesCategory = section === 'Produk' || visibleCategory === 'Semua' || t.kategori === visibleCategory;
      return matchesSearch && matchesSection && matchesCategory;
    });
  }, [treatments, section, visibleCategory, searchTerm]);
  const serviceCount = treatments.filter(t => t.jenis !== 'Produk').length;
  const productCount = treatments.length - serviceCount;

  // Form Submit handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isFormInvalid) return;

    const kategori = isProductForm ? PRODUCT_CATEGORY : formData.kategori;
    const treatment: Treatment = {
      id: editingId ?? crypto.randomUUID(),
      nama_layanan: formData.nama_layanan.trim() || 'Signature Treatment',
      kategori,
      harga_jual: Math.round(Number(formData.harga_jual)),
      // Produk tidak punya durasi; kolom DB wajib > 0, isi 1
      duration: isProductForm ? 1 : Math.round(Number(formData.duration)),
      description: formData.description.trim(),
      availableOffline: true,
      jenis: formData.jenis,
      stok_minimum: isProductForm ? Math.round(Number(formData.stok_minimum || 0)) : 0,
      icon: kategori === 'Hair Care' ? 'content_cut' : kategori === 'Reflexology' ? 'spa' : 'face'
    };

    try {
      setIsSaving(true);
      setSubmitError(null);
      if (editingId) {
        await onUpdateTreatment(treatment);
      } else {
        await onAddTreatment(treatment);
        // Stok awal produk dicatat sebagai pergerakan Restock
        const initial = Math.round(Number(formData.stok_awal || 0));
        if (isProductForm && initial > 0) {
          await onStockMovement({
            id: crypto.randomUUID(),
            service_id: treatment.id,
            change: initial,
            reason: 'Restock',
            note: 'Stok awal'
          });
        }
      }
      setIsDrawerOpen(false);
      setEditingId(null);
      setFormData(EMPTY_FORM);
    } catch (err: any) {
      console.error("Gagal menyimpan layanan ke Supabase:", err);
      setSubmitError(err.message || 'Gagal menyimpan layanan ke server cloud.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenDrawer = () => {
    setSubmitError(null);
    setIsSaving(false);
    setEditingId(null);
    setFormData({ ...EMPTY_FORM, jenis: section, kategori: categoryNames[0] ?? '' });
    setIsDrawerOpen(true);
  };

  const handleOpenEdit = (treatment: Treatment) => {
    setSubmitError(null);
    setIsSaving(false);
    setEditingId(treatment.id);
    setFormData({
      jenis: treatment.jenis === 'Produk' ? 'Produk' : 'Jasa',
      nama_layanan: treatment.nama_layanan,
      kategori: treatment.jenis === 'Produk' ? (categoryNames[0] ?? '') : treatment.kategori,
      harga_jual: treatment.harga_jual,
      duration: treatment.duration ?? 60,
      description: treatment.description || '',
      stok_awal: 0,
      stok_minimum: treatment.stok_minimum ?? 0
    });
    setIsDrawerOpen(true);
  };

  const openStockDialog = (treatment: Treatment, mode: 'Restock' | 'Adjustment' = 'Restock') => {
    setStockTarget(treatment);
    setStockMode(mode);
    setStockQty('');
    setStockNote('');
    setStockError(null);
  };

  const currentStock = stockTarget?.stok ?? 0;
  // Restock: jumlah barang masuk. Koreksi: isi stok hasil hitung fisik, selisihnya dicatat.
  const stockChange = stockQty === ''
    ? 0
    : stockMode === 'Restock' ? Math.round(Number(stockQty)) : Math.round(Number(stockQty)) - currentStock;
  const isStockQtyInvalid = stockQty === '' || Number(stockQty) < 0 || (stockMode === 'Restock' && Number(stockQty) <= 0) || stockChange === 0;

  const handleSaveStock = async () => {
    if (!stockTarget || isStockQtyInvalid) return;
    setStockSaving(true);
    setStockError(null);
    try {
      await onStockMovement({
        id: crypto.randomUUID(),
        service_id: stockTarget.id,
        change: stockChange,
        reason: stockMode,
        note: stockNote.trim() || null
      });
      setStockTarget(null);
    } catch (err) {
      setStockError(err instanceof Error ? err.message : 'Gagal menyimpan stok.');
    } finally {
      setStockSaving(false);
    }
  };

  return (
    <div className="space-y-6 font-sans" id="service-catalog-view">
      {/* Header Panel */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white rounded-2xl p-5 shadow-premium-sm border border-line">
        <div>
          <h2 className="text-lg font-bold text-ink-soft tracking-tight">Layanan &amp; Produk</h2>
          <p className="text-[11px] text-zinc-500 font-medium mt-0.5">Daftar layanan dan produk: harga, durasi, kategori, dan stok.</p>
        </div>

        {canManageCatalog ? (
          <div className="flex flex-wrap gap-2">
          {canManageCatalog && section === 'Jasa' && (
            <button
              onClick={() => setIsCategoryDialogOpen(true)}
              data-testid="open-category-dialog"
              className="min-h-12 flex items-center gap-1.5 px-4 py-2 bg-white border border-line text-ink-soft hover:bg-tint transition-all font-bold rounded-xl text-xs cursor-pointer"
            >
              <Tags className="w-4 h-4" />
              Kelola Kategori
            </button>
          )}
          <button 
            onClick={handleOpenDrawer}
            data-testid="open-add-item"
            className="min-h-12 flex items-center gap-1.5 px-4 py-2 bg-muted text-white hover:bg-ink-soft hover:shadow-premium-md transition-all font-bold rounded-xl shadow-premium-sm text-xs cursor-pointer h-9"
          >
            <Plus className="w-4 h-4" />
            {section === 'Produk' ? 'Tambah Produk' : 'Tambah Layanan'}
          </button>
          </div>
        ) : (
          <div className="text-[11px] bg-tint text-ink-soft border border-line px-3 py-2 rounded-xl font-semibold self-end" data-testid="catalog-readonly-note">
            Hanya Owner yang bisa mengubah katalog
          </div>
        )}
      </div>

      {/* Pisah tampilan: layanan jasa | produk ritel */}
      <div className="flex flex-wrap gap-2" data-testid="catalog-section">
        {([['Jasa', 'Layanan', serviceCount], ['Produk', 'Produk', productCount]] as const).map(([value, label, count]) => (
          <button
            key={value}
            onClick={() => { setSection(value); setSearchTerm(''); }}
            aria-pressed={section === value}
            data-testid={`catalog-section-${value}`}
            className={`min-h-12 px-5 rounded-full border text-xs font-bold flex items-center gap-2 cursor-pointer ${section === value ? 'bg-primary border-primary text-white' : 'bg-white border-line text-ink-soft hover:bg-tint'}`}
          >
            {value === 'Produk' ? <Package className="w-4 h-4" /> : <Scissors className="w-4 h-4" />}
            {label} ({count})
            {value === 'Produk' && lowStockProducts.length > 0 && (
              <span className="w-2 h-2 rounded-full bg-amber-500" aria-label="Ada stok menipis" />
            )}
          </button>
        ))}
      </div>

      {/* Peringatan stok menipis */}
      {section === 'Produk' && lowStockProducts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-xs" data-testid="low-stock-banner">
          <AlertCircle className="w-4.5 h-4.5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="font-bold text-amber-900">{lowStockProducts.length} produk stoknya menipis</p>
            <p className="text-amber-800 font-semibold mt-0.5 break-words">
              {lowStockProducts.map(p => `${p.nama_layanan} (${p.stok ?? 0})`).join(', ')}
            </p>
          </div>
        </div>
      )}

      {/* Nav Tabs & Search bar */}
      <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-4 border-b border-line">
        <div className="flex gap-4 md:gap-6 -mb-[1px] overflow-x-auto w-full md:w-auto">
          {section === 'Jasa' && categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`min-h-12 flex items-end font-bold text-xs pb-3.5 px-2 whitespace-nowrap transition-all border-b-2 cursor-pointer ${
                visibleCategory === cat ? 'text-muted border-muted' 
                  : 'text-zinc-400 border-transparent hover:text-muted'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64 pb-2.5 md:pb-0">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted w-3.5 h-3.5" />
          <input 
            type="text"
            placeholder={section === 'Produk' ? 'Cari produk...' : 'Cari layanan...'}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-12 bg-white border border-line rounded-xl py-2 pl-9 pr-4 text-xs font-semibold focus:outline-none focus:border-muted text-ink-soft placeholder:text-zinc-300"
          />
        </div>
      </div>

      {/* Grid of Treatment Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {filteredTreatments.map((treatment) => (
          <div 
            key={treatment.id} 
            className="bg-white border border-line rounded-2xl p-6 shadow-premium-sm hover:shadow-premium-md hover:scale-[1.01] transition-all duration-300 relative overflow-hidden group flex flex-col justify-between"
          >
            <div>
              <div className="flex justify-between items-start mb-4">
                <span className={`px-2.5 py-1 rounded-md text-[9px] font-bold tracking-wider uppercase border ${
                  treatment.jenis === 'Produk'
                    ? 'bg-zinc-900 text-white border-transparent'
                    : 'bg-tint text-ink-soft border-line-strong/50'
                }`}>
                  {treatment.kategori}
                </span>

                {canManageCatalog && (
                  <div className="flex gap-1">
                    <button 
                      onClick={() => handleOpenEdit(treatment)}
                      className="w-12 h-12 flex items-center justify-center text-ink-soft hover:text-white rounded-lg hover:bg-muted cursor-pointer transition-colors"
                      title="Edit Layanan"
                      aria-label={`Edit ${treatment.nama_layanan}`}
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button 
                      onClick={() => setDeleteTarget(treatment)}
                      className="w-12 h-12 flex items-center justify-center text-rose-500 hover:text-white rounded-lg hover:bg-rose-500 cursor-pointer transition-colors"
                      title="Nonaktifkan Layanan"
                      aria-label={`Nonaktifkan ${treatment.nama_layanan}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <h3 className="text-sm font-bold text-ink-soft mb-2">{treatment.nama_layanan}</h3>
              <p className="text-xs text-zinc-500 mb-4 leading-relaxed font-semibold">{treatment.description}</p>
            </div>

            <div className="flex items-center justify-between border-t border-line/60 pt-4.5 mt-4">
              <span className="text-xs font-bold text-muted font-mono bg-tint px-2.5 py-1 rounded-md border border-line-strong/30">
                Rp {treatment.harga_jual.toLocaleString('id-ID')}
              </span>
              {treatment.jenis === 'Produk' ? (
                <span
                  className={`flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-md border ${
                    isLowStock(treatment) ? 'bg-amber-50 text-amber-800 border-amber-200' : 'text-ink-soft border-transparent'
                  }`}
                  data-testid="product-stock"
                >
                  <Package className="w-3.5 h-3.5" />
                  Stok {treatment.stok ?? 0}
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[10px] font-bold text-ink-soft">
                  <Clock className="w-3.5 h-3.5" />
                  {treatment.duration ?? 60} menit
                </span>
              )}
              <div className="flex items-center gap-1.5 text-emerald-600 font-bold" title="Offline Available">
                <Wifi className="w-3.5 h-3.5" />
                <span className="text-[9px] uppercase tracking-wider">Offline Ok</span>
              </div>
            </div>

            {treatment.jenis === 'Produk' && userRole !== 'Kapster' && (
              <div className="flex gap-2 mt-4">
                {canManageCatalog && (<>
                <button
                  type="button"
                  onClick={() => openStockDialog(treatment, 'Restock')}
                  className="flex-1 min-h-12 flex items-center justify-center gap-1.5 rounded-xl bg-muted text-white text-xs font-bold hover:bg-ink-soft transition-colors cursor-pointer"
                  data-testid="restock-button"
                >
                  <PackagePlus className="w-4 h-4" />
                  Tambah stok
                </button>
                <button
                  type="button"
                  onClick={() => openStockDialog(treatment, 'Adjustment')}
                  className="min-h-12 px-4 rounded-xl border border-line text-ink-soft text-xs font-bold hover:bg-tint transition-colors cursor-pointer"
                >
                  Koreksi
                </button>
                </>)}
                <button
                  type="button"
                  onClick={() => onOpenStockHistory(treatment.id)}
                  aria-label={`Riwayat stok ${treatment.nama_layanan}`}
                  className={`min-h-12 rounded-xl border border-line text-ink-soft text-xs font-bold hover:bg-tint transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${canManageCatalog ? 'w-12' : 'flex-1 px-4'}`}
                  data-testid="stock-history-button"
                >
                  <History className="w-4 h-4" />
                  {!canManageCatalog && 'Riwayat stok'}
                </button>
              </div>
            )}
          </div>
        ))}

        {filteredTreatments.length === 0 && (
          <div className="col-span-full py-16 text-center text-xs text-zinc-400 font-semibold">
            {searchTerm
              ? 'Tidak ada yang cocok dengan pencarian.'
              : section === 'Produk'
                ? 'Belum ada produk ritel. Tambah lewat tombol Tambah Produk.'
                : visibleCategory === 'Semua'
                  ? 'Belum ada layanan. Tambah lewat tombol Tambah Layanan.'
                  : `Belum ada layanan di kategori "${visibleCategory}".`}
          </div>
        )}
      </div>

      {/* Dialog atur stok produk */}
      {stockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="stock-dialog-title" data-testid="stock-dialog">
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-xs" onClick={() => !stockSaving && setStockTarget(null)} />
          <div className="relative bg-white max-w-sm w-full rounded-3xl p-6 shadow-premium-lg border border-line space-y-4">
            <div>
              <h3 id="stock-dialog-title" className="text-base font-bold text-ink-soft">{stockTarget.nama_layanan}</h3>
              <p className="text-xs text-zinc-500 font-semibold mt-1">Stok sekarang: <span className="font-bold text-ink-soft">{currentStock}</span></p>
            </div>

            <div className="flex bg-tint rounded-xl p-1 gap-1">
              {(['Restock', 'Adjustment'] as const).map(mode => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => { setStockMode(mode); setStockQty(''); }}
                  aria-pressed={stockMode === mode}
                  className={`flex-1 min-h-12 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    stockMode === mode ? 'bg-white text-ink-soft shadow-premium-sm' : 'text-zinc-500'
                  }`}
                >
                  {mode === 'Restock' ? 'Barang masuk' : 'Koreksi stok'}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="stock-qty" className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider">
                {stockMode === 'Restock' ? 'Jumlah barang masuk' : 'Stok hasil hitung fisik'}
              </label>
              <input
                id="stock-qty"
                type="number"
                min={0}
                inputMode="numeric"
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full h-12 bg-tint-soft border border-line rounded-xl px-4 text-sm font-semibold text-ink-soft focus:outline-none focus:border-muted"
                data-testid="stock-qty"
              />
              {stockQty !== '' && stockChange !== 0 && (
                <p className="text-[11px] font-semibold text-zinc-500">
                  Stok jadi <span className="font-bold text-ink-soft">{currentStock + stockChange}</span> ({stockChange > 0 ? '+' : ''}{stockChange})
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="stock-note" className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider">Catatan (opsional)</label>
              <input
                id="stock-note"
                type="text"
                value={stockNote}
                onChange={(e) => setStockNote(e.target.value)}
                placeholder={stockMode === 'Restock' ? 'Contoh: kiriman supplier' : 'Contoh: 1 botol pecah'}
                className="w-full h-12 bg-tint-soft border border-line rounded-xl px-4 text-xs font-semibold text-ink-soft focus:outline-none focus:border-muted"
              />
            </div>

            {stockError && <p className="text-xs font-bold text-rose-600">{stockError}</p>}

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setStockTarget(null)}
                disabled={stockSaving}
                className="flex-1 min-h-12 rounded-xl border border-line text-ink-soft font-bold text-xs hover:bg-tint transition-colors cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveStock}
                disabled={stockSaving || isStockQtyInvalid}
                className="flex-1 min-h-12 rounded-xl bg-muted text-white font-bold text-xs hover:bg-ink-soft transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                data-testid="save-stock"
              >
                {stockSaving ? 'Menyimpan...' : 'Simpan stok'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dialog kelola kategori (Owner) */}
      {isCategoryDialogOpen && (
        <CategoryManagerDialog
          categories={categoryState.categories}
          treatments={treatments}
          isLoading={categoryState.isLoading}
          onClose={() => setIsCategoryDialogOpen(false)}
          onCreate={categoryState.create}
          onRename={categoryState.rename}
          onRemove={categoryState.remove}
        />
      )}

      {/* Dialog konfirmasi nonaktifkan layanan */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="delete-service-title" data-testid="delete-service-dialog">
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-xs" onClick={() => !isDeleting && setDeleteTarget(null)} />
          <div className="relative bg-white max-w-sm w-full rounded-3xl p-6 shadow-premium-lg border border-line">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
              <Trash2 className="w-5 h-5" />
            </div>
            <h3 id="delete-service-title" className="text-base font-bold text-ink-soft">Hapus layanan ini?</h3>
            <p className="text-xs text-zinc-500 font-semibold mt-2 leading-relaxed">
              <span className="font-bold text-ink-soft">{deleteTarget.nama_layanan}</span> akan hilang dari katalog dan Terminal POS. Riwayat transaksi yang memakai layanan ini tetap tersimpan.
            </p>
            <div className="flex gap-3 mt-6">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
                className="flex-1 min-h-12 rounded-xl border border-line text-ink-soft font-bold text-xs hover:bg-tint transition-colors cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                data-testid="confirm-delete-service"
                className="flex-1 min-h-12 rounded-xl bg-[#C85C5C] text-white font-bold text-xs hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? 'Menghapus...' : 'Ya, hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drawer Overlay Modal */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div 
            className="absolute inset-0 bg-stone-900/20 backdrop-blur-xs transition-opacity" 
            onClick={() => setIsDrawerOpen(false)}
          />

          {/* Form Panel */}
          <div className="relative w-full max-w-[460px] h-full bg-white shadow-premium-lg flex flex-col border-l border-line rounded-l-3xl overflow-hidden anim-slide-in">
            {/* Header */}
            <div className="flex justify-between items-center px-8 py-6 border-b border-line bg-tint/20">
              <h2 className="text-base font-bold text-ink-soft flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-muted" />
                {editingId ? (isProductForm ? 'Edit Produk' : 'Edit Layanan') : (isProductForm ? 'Tambah Produk Baru' : 'Tambah Layanan Baru')}
              </h2>
              <button 
                onClick={() => setIsDrawerOpen(false)}
                className="text-zinc-400 hover:text-ink-soft transition-colors p-1.5 rounded-full hover:bg-tint cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="flex-grow flex flex-col justify-between overflow-hidden">
              <div className="flex-1 overflow-y-auto px-8 py-6 space-y-5 text-xs">
                {submitError && (
                  <div className="bg-red-50 border border-red-200 p-3.5 rounded-xl text-red-950 font-bold flex flex-col gap-1 mt-1">
                    <span className="flex items-center gap-1.5 text-red-700 text-[10px] uppercase tracking-widest font-bold">
                      <AlertCircle className="w-4 h-4 text-red-600" />
                      Gagal Menyimpan!
                    </span>
                    <p className="text-[11px] font-bold leading-relaxed">{submitError}</p>
                  </div>
                )}

                {/* Field: Service Name */}
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider">{isProductForm ? 'Nama Produk *' : 'Nama Layanan *'}</label>
                  <input 
                    type="text"
                    required
                    name="nama_layanan"
                    value={formData.nama_layanan}
                    onChange={handleInputChange}
                    placeholder={isProductForm ? 'Contoh: Pomade Water Based 100g' : 'Contoh: Signature Hair Spa'}
                    className="w-full bg-tint-soft border border-line rounded-xl px-4 py-3 font-semibold text-xs text-ink-soft focus:outline-none focus:ring-2 focus:ring-muted/20 focus:border-muted shadow-premium-sm transition-all"
                  />
                </div>

                {/* Field: Category (jasa saja; produk otomatis "Produk Ritel") */}
                {!isProductForm && (
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider">Kategori *</label>
                  <select 
                    name="kategori"
                    value={formData.kategori}
                    onChange={handleInputChange}
                    className="w-full bg-tint-soft border border-line rounded-xl px-4 py-3 font-semibold text-xs text-ink-soft focus:outline-none focus:ring-2 focus:ring-muted/20 focus:border-muted shadow-premium-sm transition-all cursor-pointer"
                  >
                    {formCategoryOptions.length === 0 && <option value="">Belum ada kategori</option>}
                    {formCategoryOptions.map(nama => <option key={nama} value={nama}>{nama}</option>)}
                  </select>
                </div>
                )}

                {/* Field: Price */}
                <div className="space-y-1.5 relative">
                  <label className={`block text-[10px] font-bold uppercase tracking-wider ${showPriceError ? 'text-red-500' : 'text-ink-soft'}`}>
                    Harga Jual (IDR) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted font-bold text-xs">Rp</span>
                    <input 
                      type="number"
                      name="harga_jual"
                      required
                      placeholder="0"
                      value={formData.harga_jual}
                      onChange={handleInputChange}
                      className={`w-full rounded-xl pl-10 pr-10 py-3 text-xs font-semibold focus:outline-none transition-all ${
                        showPriceError 
                          ? 'bg-red-50/50 border-2 border-red-500 text-red-900 focus:ring-2 focus:ring-red-200' 
                          : 'bg-tint-soft focus:bg-white border border-line text-ink-soft focus:border-muted'
                      }`}
                    />
                    {showPriceError && (
                      <span className="absolute right-4 top-1/2 -translate-y-1/2 text-red-500">
                        <AlertCircle className="w-4 h-4" />
                      </span>
                    )}
                  </div>
                  {showPriceError && (
                    <p className="text-xs text-red-600 bg-red-50/70 border border-red-100 p-3 rounded-xl mt-1.5 font-bold flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 text-red-600 flex-shrink-0" />
                      Harga mustahil: Nilai minus atau nol dilarang oleh aturan Supabase Catalog.
                    </p>
                  )}
                </div>

                {/* Field: Duration (jasa) atau stok (produk) */}
                {isProductForm ? (
                  <div className="grid grid-cols-2 gap-3">
                    {!editingId && (
                      <div className="space-y-1.5">
                        <label htmlFor="stok_awal" className="block text-[10px] font-bold uppercase tracking-wider text-ink-soft">Stok awal</label>
                        <input
                          id="stok_awal"
                          type="number"
                          name="stok_awal"
                          min={0}
                          value={formData.stok_awal}
                          onChange={handleInputChange}
                          className="w-full bg-tint-soft border border-line rounded-xl px-4 py-3 text-xs font-semibold text-ink-soft focus:outline-none focus:border-muted"
                          data-testid="form-stok-awal"
                        />
                      </div>
                    )}
                    <div className={`space-y-1.5 ${editingId ? 'col-span-2' : ''}`}>
                      <label htmlFor="stok_minimum" className="block text-[10px] font-bold uppercase tracking-wider text-ink-soft">Stok minimum</label>
                      <input
                        id="stok_minimum"
                        type="number"
                        name="stok_minimum"
                        min={0}
                        value={formData.stok_minimum}
                        onChange={handleInputChange}
                        className="w-full bg-tint-soft border border-line rounded-xl px-4 py-3 text-xs font-semibold text-ink-soft focus:outline-none focus:border-muted"
                        data-testid="form-stok-minimum"
                      />
                    </div>
                    <p className="col-span-2 text-[11px] text-zinc-500 font-semibold -mt-1">Muncul peringatan stok menipis kalau stok sama atau di bawah stok minimum.</p>
                    {editingId && (
                      <p className="col-span-2 text-[11px] text-zinc-500 font-semibold">Stok diubah lewat tombol Tambah stok / Koreksi di kartu produk.</p>
                    )}
                  </div>
                ) : (
                <div className="space-y-1.5">
                  <label className={`block text-[10px] font-bold uppercase tracking-wider ${showDurationError ? 'text-red-500' : 'text-ink-soft'}`}>Durasi Pengerjaan (Menit) *</label>
                  <input 
                    type="number"
                    name="duration"
                    required
                    min={1}
                    value={formData.duration}
                    onChange={handleInputChange}
                    placeholder="60"
                    className={`w-full rounded-xl px-4 py-3 text-xs font-semibold focus:outline-none transition-all ${
                      showDurationError
                        ? 'bg-red-50/50 border-2 border-red-500 text-red-900 focus:ring-2 focus:ring-red-200'
                        : 'bg-tint-soft border border-line text-ink-soft focus:ring-2 focus:ring-muted/20 focus:border-muted shadow-premium-sm'
                    }`}
                  />
                  {showDurationError && (
                    <p className="text-xs text-red-600 font-bold">Durasi harus lebih dari 0 menit.</p>
                  )}
                </div>
                )}

                {/* Field: Description */}
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-ink-soft">Deskripsi Layanan</label>
                  <textarea 
                    name="description"
                    rows={3}
                    value={formData.description}
                    onChange={handleInputChange}
                    placeholder="Masukkan deskripsi teknik kerja..."
                    className="w-full bg-tint-soft border border-line rounded-xl px-4 py-3 text-xs font-semibold text-ink-soft focus:outline-none focus:ring-2 focus:ring-muted/20 focus:border-muted resize-none transition-all shadow-premium-sm"
                  />
                </div>
              </div>

              {/* Drawer Footer */}
              <div className="px-8 py-6 border-t border-line flex justify-end gap-3.5 bg-tint/20">
                <button 
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-[10px] text-zinc-500 border border-line hover:bg-zinc-100 transition-colors"
                >
                  Batal
                </button>
                <button 
                  type="submit"
                  disabled={isFormInvalid || isSaving}
                  className={`px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-[10px] text-white transition-all cursor-pointer ${
                    isFormInvalid || isSaving
                      ? 'bg-zinc-200 text-zinc-400 border border-line cursor-not-allowed opacity-50 shadow-none' 
                      : 'bg-muted hover:bg-ink-soft shadow-premium-sm hover:shadow-premium-md'
                  }`}
                >
                  {isSaving ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : isProductForm ? 'Simpan Produk' : 'Simpan Layanan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
