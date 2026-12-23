import { describe, it, expect } from 'vitest';
import { getCommissionRange, addDaysYmd, buildCommissionCsv, summarizeCommission, jakartaYmd, BarberCommissionRow } from './commissionReport';

describe('commissionReport', () => {
  it('jakartaYmd memakai zona Asia/Jakarta', () => {
    // 2026-12-23 18:30 UTC = 2026-12-24 01:30 WIB
    expect(jakartaYmd(new Date('2026-12-23T18:30:00Z'))).toBe('2026-12-24');
  });

  it('addDaysYmd melewati batas bulan dan tahun', () => {
    expect(addDaysYmd('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysYmd('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('rentang hari ini = [00:00, besok 00:00) WIB', () => {
    expect(getCommissionRange('today', '2026-12-23')).toMatchObject({
      start: '2026-12-23T00:00:00+07:00',
      end: '2026-12-24T00:00:00+07:00',
    });
  });

  it('7 hari terakhir termasuk hari ini', () => {
    expect(getCommissionRange('last7', '2026-12-23')).toMatchObject({ fromYmd: '2026-12-17', toYmd: '2026-12-23' });
  });

  it('bulan ini mulai tanggal 1', () => {
    expect(getCommissionRange('thisMonth', '2026-12-23').start).toBe('2026-12-01T00:00:00+07:00');
  });

  it('rentang custom inklusif dan ditukar kalau terbalik', () => {
    expect(getCommissionRange('custom', '2026-12-23', '2026-12-10', '2026-12-05')).toMatchObject({
      start: '2026-12-05T00:00:00+07:00',
      end: '2026-12-11T00:00:00+07:00',
    });
  });

  const rows: BarberCommissionRow[] = [
    { barber_id: 'b1', barber_name: 'Andi', commission_rate: 40, service_count: 3, gross_sales: 225000, commission_total: 90000 },
    { barber_id: null, barber_name: 'Tanpa kapster', commission_rate: null, service_count: 1, gross_sales: 40000, commission_total: 0 },
  ];

  it('ringkasan menjumlah semua baris', () => {
    expect(summarizeCommission(rows)).toEqual({ serviceCount: 4, grossSales: 265000, commissionTotal: 90000 });
  });

  it('CSV punya header dan satu baris per kapster', () => {
    const csv = buildCommissionCsv(rows, '2026-12-01', '2026-12-23').split('\n');
    expect(csv).toHaveLength(3);
    expect(csv[1]).toBe('2026-12-01 s.d. 2026-12-23,Andi,40,3,225000,90000');
  });
});
