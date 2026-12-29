// Unduh laporan sebagai CSV (pemisah koma, format standar).
// Catatan: Excel dengan format regional Indonesia memakai ';' sebagai pemisah daftar,
// sehingga file ini bisa terbuka dalam satu kolom di sana (pakai Data > Text to Columns,
// atau ganti CSV_SEPARATOR). BOM UTF-8 di awal file supaya huruf non-ASCII tidak rusak di Excel.

export const CSV_SEPARATOR = ',';

export type CsvValue = string | number | null | undefined;

/**
 * Satu sel CSV. Teks yang diawali = + - @ diberi tanda kutip tunggal supaya Excel
 * tidak menjalankannya sebagai rumus (keterangan diketik kasir). Angka tidak diubah.
 */
export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildCsv(header: string[], rows: CsvValue[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(CSV_SEPARATOR)).join('\n');
}

/** Waktu Asia/Jakarta untuk kolom CSV: "2026-12-29 10:46". */
export function csvDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString('sv-SE', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Nama file per periode, mis. "riwayat-transaksi_2026-12-01_2026-12-29.csv". */
export function csvFileName(prefix: string, from: string, to: string): string {
  return from === to ? `${prefix}_${from}.csv` : `${prefix}_${from}_${to}.csv`;
}

export function downloadCsv(fileName: string, csv: string): void {
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
