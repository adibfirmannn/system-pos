import { useState } from 'react';
import { Receipt, Package, Wallet } from 'lucide-react';
import type { Barber, CashShift, Customer, Treatment } from '../types';
import TransactionHistoryView from './pos/TransactionHistoryView';
import ReceiptModal from './pos/ReceiptModal';
import StockHistoryView from './StockHistoryView';
import CashMovementHistoryView from './CashMovementHistoryView';
import type { CashMovementQueueItem } from '../utils/cashMovements';
import { HistoryEntry, historySubtotal, historyToCart } from '../utils/transactionHistory';

export type HistoryTab = 'transaksi' | 'stok' | 'kas';

interface HistoryViewProps {
  initialTab: HistoryTab;
  /** Produk terpilih saat tab Stok dibuka dari kartu produk (null = semua produk). */
  initialProductId: string | null;
  treatments: Treatment[];
  barbers: Barber[];
  isOnline: boolean;
  activeShift: CashShift | null;
  /** Antrean offline: tip & kas keluar yang belum terkirim ikut tampil di tab Tip & Kas Keluar. */
  offlineQueue: CashMovementQueueItem[];
  onBackToPos: () => void;
}

// ReceiptModal butuh data pelanggan aktif; untuk cetak ulang nama diambil dari nota (CHECKOUT_V2).
const REPRINT_CUSTOMER: Customer = { id: '', name: '', phone: '', totalVisits: 0, tier: 'Silver' };

/** Halaman Riwayat: tab Transaksi (nota), Stok (keluar-masuk barang), dan Tip & Kas Keluar. */
export default function HistoryView({ initialTab, initialProductId, treatments, barbers, isOnline, activeShift, offlineQueue, onBackToPos }: HistoryViewProps) {
  const [tab, setTab] = useState<HistoryTab>(initialTab);
  const [reprintEntry, setReprintEntry] = useState<HistoryEntry | null>(null);

  return (
    <div className="space-y-4 font-sans" data-testid="history-page">
      <div className="flex flex-wrap gap-2" data-testid="history-tabs">
        {([['transaksi', 'Transaksi', Receipt], ['stok', 'Stok', Package], ['kas', 'Tip & Kas Keluar', Wallet]] as const).map(([value, label, Icon]) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            aria-pressed={tab === value}
            data-testid={`history-tab-${value}`}
            className={`min-h-12 px-5 rounded-full border text-xs font-bold flex items-center gap-2 cursor-pointer ${tab === value ? 'bg-primary border-primary text-white' : 'bg-white border-line text-ink-soft hover:bg-tint'}`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Tinggi tetap untuk semua tab: tabel punya area gulir sendiri */}
      <div className="flex h-[calc(100dvh-220px)] min-h-[480px]">
      {tab === 'transaksi' ? (
          <TransactionHistoryView
            isOpen
            onClose={onBackToPos}
            operatorName={activeShift?.operator_name || 'Front Desk'}
            isOnline={isOnline}
            treatments={treatments}
            barbers={barbers}
            onReprint={setReprintEntry}
          />
      ) : tab === 'stok' ? (
        <StockHistoryView treatments={treatments} isOnline={isOnline} initialProductId={initialProductId} />
      ) : (
        <CashMovementHistoryView barbers={barbers} isOnline={isOnline} offlineQueue={offlineQueue} />
      )}
      </div>

      {reprintEntry && (
        <ReceiptModal
          barbers={barbers}
          isOpen
          onClose={() => setReprintEntry(null)}
          activeShift={activeShift}
          capturedCustomerName={reprintEntry.customerName}
          customerPhone={reprintEntry.customerPhone}
          activeCustomer={REPRINT_CUSTOMER}
          CHECKOUT_V2_ENABLED
          paymentMethod={reprintEntry.paymentMethod}
          isOnline={isOnline}
          offlineVerificationMode="sender"
          senderName=""
          cart={historyToCart(reprintEntry, treatments)}
          subtotal={historySubtotal(reprintEntry)}
          discountAmount={reprintEntry.discountAmount}
          activeDiscount={null}
          grandTotal={reprintEntry.total}
          transactionId={reprintEntry.id}
          transactionAt={reprintEntry.createdAt}
          reprintStatus={reprintEntry.status}
        />
      )}
    </div>
  );
}
