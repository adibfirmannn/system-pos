import { useQuery } from '@tanstack/react-query';
import { BarberCommissionRow } from '../utils/commissionReport';

/** Rekap komisi kapster dari RPC get_barber_commission_report (hanya transaksi Done). */
export function useBarberCommissionReport(start: string, end: string, isOnline: boolean) {
  return useQuery({
    queryKey: ['barber-commission-report', start, end],
    enabled: isOnline,
    queryFn: async (): Promise<BarberCommissionRow[]> => {
      const { supabase } = await import('../lib/supabaseClient');
      const { data, error } = await supabase.rpc('get_barber_commission_report', { p_start: start, p_end: end });
      if (error) throw error;
      return (data || []).map((r: BarberCommissionRow) => ({
        barber_id: r.barber_id,
        barber_name: r.barber_name,
        commission_rate: r.commission_rate === null ? null : Number(r.commission_rate),
        service_count: Number(r.service_count),
        gross_sales: Number(r.gross_sales),
        commission_total: Number(r.commission_total),
      }));
    },
  });
}
