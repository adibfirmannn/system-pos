// Profil toko yang tampil di struk dan header aplikasi.
// Kosongkan field yang belum ada; baris kosong tidak dicetak di struk.
export const SHOP_PROFILE = {
  name: 'Black Barber',
  tagline: 'Barbershop',
  phone: '',
  instagram: '',
  address: '',
  footerNote: 'Terima kasih sudah mampir di Black Barber',
} as const;

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  Cash: 'Tunai',
  QRIS: 'QRIS',
  'Bank Transfer': 'Transfer Bank',
};
