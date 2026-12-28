import { describe, it, expect } from 'vitest';
import { addCartLine, removeCartLine, setCartLineBarber, cartLineKey, countLinesWithoutBarber } from './cartLines';
import { CartItem, Treatment } from '../types';

const haircut = { id: 'svc-cut', nama_layanan: 'Potong', harga_jual: 75000 } as Treatment;
const shave = { id: 'svc-shave', nama_layanan: 'Cukur', harga_jual: 30000 } as Treatment;

describe('cartLines', () => {
  it('layanan + kapster sama digabung jadi qty', () => {
    let cart: CartItem[] = [];
    cart = addCartLine(cart, haircut, 'b1');
    cart = addCartLine(cart, haircut, 'b1');
    expect(cart).toHaveLength(1);
    expect(cart[0].quantity).toBe(2);
  });

  it('layanan sama dengan kapster beda jadi dua baris', () => {
    let cart: CartItem[] = [];
    cart = addCartLine(cart, haircut, 'b1');
    cart = addCartLine(cart, haircut, 'b2');
    expect(cart).toHaveLength(2);
    expect(cart.map((i) => i.barberId)).toEqual(['b1', 'b2']);
  });

  it('ganti kapster ke kapster baris lain menggabungkan qty', () => {
    let cart: CartItem[] = [];
    cart = addCartLine(cart, haircut, 'b1');
    cart = addCartLine(cart, haircut, 'b2');
    cart = setCartLineBarber(cart, cartLineKey(cart[1]), 'b1');
    expect(cart).toHaveLength(1);
    expect(cart[0]).toMatchObject({ barberId: 'b1', quantity: 2 });
  });

  it('ganti kapster tanpa kembaran hanya mengubah baris itu', () => {
    let cart: CartItem[] = addCartLine([], shave, null);
    cart = setCartLineBarber(cart, cartLineKey(cart[0]), 'b3');
    expect(cart).toEqual([{ treatment: shave, quantity: 1, barberId: 'b3' }]);
  });

  it('hapus mengurangi qty lalu membuang baris', () => {
    let cart: CartItem[] = addCartLine(addCartLine([], haircut, 'b1'), haircut, 'b1');
    const key = cartLineKey(cart[0]);
    cart = removeCartLine(cart, key);
    expect(cart[0].quantity).toBe(1);
    cart = removeCartLine(cart, key);
    expect(cart).toEqual([]);
  });

  it('menghitung baris tanpa kapster', () => {
    const cart = addCartLine(addCartLine([], haircut, null), shave, 'b1');
    expect(countLinesWithoutBarber(cart)).toBe(1);
  });

  it('produk ritel tanpa kapster dan tidak memblokir checkout', () => {
    const pomade = { id: 'prd-pomade', nama_layanan: 'Pomade', harga_jual: 85000, jenis: 'Produk' } as Treatment;
    const cart = addCartLine(addCartLine([], pomade, 'b1'), haircut, 'b1');
    expect(cart[0].barberId).toBeNull();
    expect(countLinesWithoutBarber(cart)).toBe(0);
  });
});
