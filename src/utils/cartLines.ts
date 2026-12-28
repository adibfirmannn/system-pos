// Operasi keranjang POS: satu baris per (layanan, kapster).
// Fungsi murni — dipakai POSTerminalView, diuji di cartLines.test.ts.
import { CartItem, Treatment } from '../types';

export function cartLineKey(item: Pick<CartItem, 'treatment' | 'barberId'>): string {
  return `${item.treatment.id}::${item.barberId ?? ''}`;
}

/** Tambah 1 layanan dengan kapster default. Gabung ke baris yang sama kalau sudah ada. */
export function addCartLine(cart: CartItem[], treatment: Treatment, barberId: string | null): CartItem[] {
  // Produk ritel tidak punya kapster
  if (treatment.jenis === 'Produk') barberId = null;
  const key = cartLineKey({ treatment, barberId });
  if (cart.some((item) => cartLineKey(item) === key)) {
    return cart.map((item) => (cartLineKey(item) === key ? { ...item, quantity: item.quantity + 1 } : item));
  }
  return [...cart, { treatment, quantity: 1, barberId }];
}

/** Kurangi 1 dari baris; hapus baris kalau qty habis. */
export function removeCartLine(cart: CartItem[], lineKey: string): CartItem[] {
  const target = cart.find((item) => cartLineKey(item) === lineKey);
  if (!target) return cart;
  if (target.quantity > 1) {
    return cart.map((item) => (cartLineKey(item) === lineKey ? { ...item, quantity: item.quantity - 1 } : item));
  }
  return cart.filter((item) => cartLineKey(item) !== lineKey);
}

/** Ganti kapster satu baris. Kalau jadi sama dengan baris lain, keduanya digabung. */
export function setCartLineBarber(cart: CartItem[], lineKey: string, barberId: string | null): CartItem[] {
  const target = cart.find((item) => cartLineKey(item) === lineKey);
  if (!target) return cart;
  const updated = { ...target, barberId };
  const newKey = cartLineKey(updated);
  if (newKey === lineKey) return cart;

  const twin = cart.find((item) => cartLineKey(item) === newKey);
  if (twin) {
    return cart
      .filter((item) => cartLineKey(item) !== lineKey)
      .map((item) => (cartLineKey(item) === newKey ? { ...item, quantity: item.quantity + target.quantity } : item));
  }
  return cart.map((item) => (cartLineKey(item) === lineKey ? updated : item));
}

/** Produk ritel tidak dikerjakan kapster. */
export function isProduct(item: Pick<CartItem, 'treatment'>): boolean {
  return item.treatment.jenis === 'Produk';
}

/** Hanya baris jasa yang wajib punya kapster; produk ritel tidak. */
export function countLinesWithoutBarber(cart: CartItem[]): number {
  return cart.filter((item) => !isProduct(item) && !item.barberId).length;
}
