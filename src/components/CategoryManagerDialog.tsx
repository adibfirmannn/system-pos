import { useState } from 'react';
import { X, Plus, Pencil, Trash2, Tags } from 'lucide-react';
import type { ServiceCategory, Treatment } from '../types';
import { countServicesInCategory, validateCategoryName } from '../utils/serviceCategories';

interface CategoryManagerDialogProps {
  categories: ServiceCategory[];
  treatments: Treatment[];
  isLoading: boolean;
  onClose: () => void;
  onCreate: (nama: string) => Promise<void>;
  onRename: (category: ServiceCategory, nama: string) => Promise<void>;
  onRemove: (category: ServiceCategory) => Promise<void>;
}

const INPUT_CLASS = 'flex-1 min-w-0 h-12 px-4 bg-tint-soft border border-line rounded-xl text-sm font-semibold text-ink-soft focus:outline-none focus:border-muted';
const ICON_BUTTON = 'w-12 h-12 shrink-0 rounded-xl flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

/** Dialog kelola kategori layanan jasa (Owner): tambah, ganti nama, hapus. */
export default function CategoryManagerDialog({ categories, treatments, isLoading, onClose, onCreate, onRename, onRemove }: CategoryManagerDialogProps) {
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>, after: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      after();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kategori.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = () => {
    const msg = validateCategoryName(newName, categories);
    if (msg) return setError(msg);
    run(() => onCreate(newName), () => setNewName(''));
  };

  const handleRename = (category: ServiceCategory) => {
    const msg = validateCategoryName(editName, categories, category.id);
    if (msg) return setError(msg);
    run(() => onRename(category, editName), () => setEditingId(null));
  };

  const askDelete = (category: ServiceCategory) => {
    const used = countServicesInCategory(treatments, category.nama);
    setEditingId(null);
    if (used > 0) {
      setDeleteId(null);
      setError(`Kategori "${category.nama}" masih dipakai ${used} layanan. Pindahkan layanannya ke kategori lain dulu.`);
      return;
    }
    setError(null);
    setDeleteId(category.id);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="category-dialog-title" data-testid="category-dialog">
      <div className="absolute inset-0 bg-black/40" onClick={busy ? undefined : onClose} />
      <div className="relative bg-white rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col shadow-premium-md border border-line">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-line">
          <Tags className="w-5 h-5 text-muted" />
          <h3 id="category-dialog-title" className="flex-1 text-sm font-bold text-ink-soft">Kelola Kategori Layanan</h3>
          <button onClick={onClose} disabled={busy} aria-label="Tutup" className={`${ICON_BUTTON} -mr-2 text-zinc-500 hover:bg-tint`}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <form
            className="flex gap-2"
            onSubmit={(e) => { e.preventDefault(); handleCreate(); }}
          >
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nama kategori baru"
              aria-label="Nama kategori baru"
              maxLength={100}
              data-testid="category-new-name"
              className={INPUT_CLASS}
            />
            <button
              type="submit"
              disabled={busy || !newName.trim()}
              data-testid="category-add"
              className="h-12 px-4 shrink-0 rounded-xl bg-muted text-white text-xs font-bold flex items-center gap-1.5 hover:bg-ink-soft cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" /> Tambah
            </button>
          </form>

          {error && (
            <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl p-3" role="alert" data-testid="category-error">{error}</p>
          )}

          {isLoading ? (
            <p className="text-xs text-zinc-500 text-center py-4">Memuat kategori...</p>
          ) : categories.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-4">Belum ada kategori.</p>
          ) : (
            <ul className="border border-line rounded-2xl divide-y divide-line" data-testid="category-list">
              {categories.map((c) => {
                const used = countServicesInCategory(treatments, c.nama);
                if (editingId === c.id) {
                  return (
                    <li key={c.id} className="p-3">
                      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); handleRename(c); }}>
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          aria-label={`Nama baru untuk ${c.nama}`}
                          maxLength={100}
                          autoFocus
                          data-testid="category-edit-name"
                          className={INPUT_CLASS}
                        />
                        <button type="submit" disabled={busy} data-testid="category-save" className="h-12 px-4 shrink-0 rounded-xl bg-muted text-white text-xs font-bold hover:bg-ink-soft cursor-pointer disabled:opacity-40">
                          Simpan
                        </button>
                        <button type="button" onClick={() => setEditingId(null)} disabled={busy} className="h-12 px-3 shrink-0 rounded-xl border border-line text-xs font-bold text-ink-soft hover:bg-tint cursor-pointer">
                          Batal
                        </button>
                      </form>
                      {used > 0 && <p className="text-[11px] text-zinc-500 mt-2">{used} layanan ikut pindah ke nama baru.</p>}
                    </li>
                  );
                }
                if (deleteId === c.id) {
                  return (
                    <li key={c.id} className="p-3 bg-rose-50/50" data-testid="category-delete-confirm">
                      <p className="text-xs font-bold text-ink-soft mb-2">Hapus kategori "{c.nama}"?</p>
                      <div className="flex gap-2 justify-end">
                        <button onClick={() => setDeleteId(null)} disabled={busy} className="h-12 px-4 rounded-xl border border-line text-xs font-bold text-ink-soft hover:bg-tint cursor-pointer">
                          Batal
                        </button>
                        <button
                          onClick={() => run(() => onRemove(c), () => setDeleteId(null))}
                          disabled={busy}
                          data-testid="category-confirm-delete"
                          className="h-12 px-4 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer disabled:opacity-40"
                        >
                          Ya, hapus
                        </button>
                      </div>
                    </li>
                  );
                }
                return (
                  <li key={c.id} className="flex items-center gap-2 pl-4 pr-2 py-1" data-testid="category-row">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-ink-soft truncate">{c.nama}</p>
                      <p className="text-[11px] text-zinc-500">{used} layanan</p>
                    </div>
                    <button
                      onClick={() => { setDeleteId(null); setError(null); setEditingId(c.id); setEditName(c.nama); }}
                      disabled={busy}
                      aria-label={`Ubah nama ${c.nama}`}
                      data-testid="category-edit"
                      className={`${ICON_BUTTON} text-zinc-500 hover:bg-tint hover:text-muted`}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => askDelete(c)}
                      disabled={busy}
                      aria-label={`Hapus ${c.nama}`}
                      data-testid="category-delete"
                      className={`${ICON_BUTTON} text-zinc-500 hover:bg-red-50 hover:text-red-600`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-[11px] text-zinc-500">Produk ritel selalu memakai kategori "Produk Ritel" dan tidak diatur di sini.</p>
        </div>
      </div>
    </div>
  );
}
