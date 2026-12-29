import { 
  BarChart2, 
  ShoppingBag, 
  Users, 
  Calendar, 
  Settings, 
  Plus, 
  User, 
  LogOut,
  LayoutDashboard,
  ChevronRight,
  Armchair,
  History,
  Scissors,
  UserCog
} from 'lucide-react';

interface SidebarProps {
  currentTab: string;
  onTabChange: (tab: string) => void;
  onLogout: () => void;
  userRole?: string;
  /** true = sidebar penuh 260px, false = rel ikon 72px. */
  expanded: boolean;
  /** Layar HP (<768px): menu jadi laci, tersembunyi total saat tertutup (tanpa rel ikon). */
  mobile?: boolean;
  currentUser?: {
    email: string;
    nama_lengkap: string;
  };
}

export default function Sidebar({ 
  currentTab, 
  onTabChange, 
  onLogout, 
  userRole = 'Kasir/Front Desk',
  expanded,
  mobile = false,
  currentUser
}: SidebarProps) {
  // Menu dikelompokkan per pekerjaan; item disaring per role (penegakan izin tetap di RLS).
  const isOwner = userRole === 'Owner/Manager';
  const canSell = userRole !== 'Kapster';
  const navGroups: Array<{ label: string; items: Array<{ id: string; label: string; icon: typeof ShoppingBag }> }> = [
    { label: 'Ringkasan', items: isOwner ? [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }] : [] },
    {
      label: 'Operasional',
      items: [
        ...(canSell ? [{ id: 'pos', label: 'Kasir', icon: ShoppingBag }] : []),
        ...(canSell ? [{ id: 'queue', label: 'Antrean Walk-in', icon: Armchair }] : []),
        { id: 'appointments', label: 'Booking', icon: Calendar },
        ...(canSell ? [{ id: 'history', label: 'Riwayat Transaksi', icon: History }] : []),
      ],
    },
    {
      label: 'Data',
      items: [
        { id: 'catalog', label: 'Layanan & Produk', icon: Scissors },
        { id: 'customers', label: 'Pelanggan', icon: Users },
        ...(isOwner ? [{ id: 'users', label: 'Pengguna & Akses', icon: UserCog }] : []),
      ],
    },
    { label: 'Sistem', items: [{ id: 'settings', label: 'Pengaturan', icon: Settings }] },
  ].filter((group) => group.items.length > 0);

  // Role display label mapping
  const roleLabel = userRole === 'Owner/Manager' 
    ? 'PEMILIK/MANAJER'
    : userRole === 'Kasir/Front Desk'
    ? 'KASIR/RESEPSIONIS'
    : 'KAPSTER';

  const roleColor = userRole === 'Owner/Manager'
    ? 'bg-tint text-primary border border-line'
    : userRole === 'Kasir/Front Desk'
    ? 'bg-tint-soft text-secondary border border-line'
    : 'bg-gray-50 text-gray-500 border border-gray-200';

  // Penuh (260px) atau rel ikon (72px). Dibuka/ditutup lewat tombol di header (App.tsx).
  const full = expanded;
  const pick = (rail: string, wide: string) => (full ? wide : rail);

  return (
    <aside
      className={`${mobile ? (expanded ? 'flex' : 'hidden') : 'hidden md:flex'} flex-col bg-white border-r border-line shadow-premium-sm h-screen fixed left-0 top-0 z-40 font-sans transition-[width] duration-200 ${pick('w-[72px]', 'w-[260px]')}`}
      data-testid="sidebar"
      data-expanded={full ? 'true' : 'false'}
    >
      {/* ── HEADER ── */}
      <div className={`${pick('px-3', 'px-5')} pt-6 pb-4 border-b border-line`}>
        <div className={`flex items-center ${pick('justify-center', 'justify-start')} gap-2.5 mb-0.5`}>
          {/* Logo Icon */}
          <img
            src="/brand/logo-mark.png"
            alt="Black Barber"
            className="w-10 h-10 rounded-full flex-shrink-0"
          />
          {full && (
            <div className="min-w-0">
              <h1 className="text-base font-extrabold text-primary tracking-tight leading-none whitespace-nowrap">Black Barber</h1>
              <p className="text-[9px] font-bold text-secondary uppercase tracking-widest leading-tight mt-0.5 opacity-80 whitespace-nowrap">
                Barbershop POS
              </p>
            </div>
          )}
        </div>
      </div>

      {/* ── CTA BUTTON ── */}
      <div className={`${pick('px-2.5', 'px-4')} pt-4 pb-2`}>
        {userRole !== 'Kapster' ? (
          <button 
            onClick={() => onTabChange('pos')}
            aria-label="Transaksi Baru"
            title="Transaksi Baru"
            className={`w-full min-h-12 bg-secondary text-white hover:bg-primary transition-all duration-200 rounded-full py-2.5 ${pick('px-0', 'px-4')} flex justify-center items-center gap-2 font-bold cursor-pointer text-xs shadow-[0_4px_14px_rgba(0,0,0,0.30)] hover:shadow-[0_6px_20px_rgba(0,0,0,0.40)] hover:-translate-y-0.5 active:translate-y-0 uppercase tracking-wider whitespace-nowrap`}
          >
            <Plus className={`${pick('w-4 h-4', 'w-3.5 h-3.5')} flex-shrink-0`} />
            {full && <span>Transaksi Baru</span>}
          </button>
        ) : (
          <div className="w-full min-h-12 bg-gray-50 text-gray-400 border border-gray-200 rounded-full py-2.5 px-4 flex justify-center items-center gap-2 font-semibold text-xs select-none opacity-70 cursor-not-allowed whitespace-nowrap">
            <Plus className="w-3.5 h-3.5 flex-shrink-0" />
            {full && <span>Menu POS Terkunci</span>}
          </div>
        )}
      </div>

      {/* ── NAVIGATION ── */}
      <nav className={`flex-1 flex flex-col gap-0.5 overflow-y-auto overflow-x-hidden ${pick('px-2.5', 'px-3')} py-2`}>
        {navGroups.map((group, groupIndex) => (
          <div key={group.label} className={groupIndex > 0 ? 'mt-3' : ''} role="group" aria-label={group.label}>
            {full ? (
              <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-gray-400 whitespace-nowrap">{group.label}</p>
            ) : (
              groupIndex > 0 && <div className="mx-2 mb-3 border-t border-line" aria-hidden="true" />
            )}
            <div className="flex flex-col gap-0.5">
        {group.items.map((item) => {
          const IconComponent = item.icon;
          const isActive = currentTab === item.id;

          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              title={item.label}
              className={`
                group flex items-center ${pick('justify-center', 'justify-start')} gap-3 min-h-12 px-3 py-2.5 rounded-xl font-medium text-[13px] 
                transition-all duration-200 cursor-pointer w-full text-left whitespace-nowrap
                ${isActive 
                  ? 'bg-secondary text-white font-semibold shadow-[0_4px_12px_rgba(0,0,0,0.25)]' 
                  : 'text-gray-500 hover:bg-tint-soft hover:text-primary'
                }
              `}
            >
              <IconComponent 
                className={`w-[17px] h-[17px] flex-shrink-0 transition-colors ${
                  isActive ? 'text-white' : 'text-gray-400 group-hover:text-secondary'
                }`} 
              />
              {full && <span className="flex-1 leading-none">{item.label}</span>}
              {full && isActive && (
                <ChevronRight className="w-3.5 h-3.5 text-white/60 ml-auto flex-shrink-0" />
              )}
            </button>
          );
        })}
            </div>
          </div>
        ))}
      </nav>

      {/* ── FOOTER / USER SECTION ── */}
      <div className={`${pick('px-2.5', 'px-4')} pt-3 pb-4 border-t border-line`}>
        {/* User Info Card */}
        <div className={`rounded-2xl py-3 mb-3 ${pick('', 'bg-tint-soft px-3 border border-line')}`} title={currentUser?.nama_lengkap || currentUser?.email || 'Pengguna'}>
          <div className={`flex items-center ${pick('justify-center', 'justify-start')} gap-3`}>
            {/* Avatar */}
            <div className="w-9 h-9 rounded-xl bg-secondary flex items-center justify-center flex-shrink-0 shadow-[0_2px_8px_rgba(0,0,0,0.25)]">
              <User className="w-4 h-4 text-white" />
            </div>
            {full && (
              <div className="min-w-0 flex-1">
                <span className="text-xs font-bold text-primary block truncate max-w-[140px] leading-tight">
                  {currentUser?.nama_lengkap || currentUser?.email || 'Pengguna'}
                </span>
                <span className={`text-[9px] font-bold uppercase tracking-wider mt-0.5 inline-block px-1.5 py-0.5 rounded-md ${roleColor}`}>
                  {roleLabel}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Logout */}
        <button 
          onClick={onLogout}
          aria-label="Keluar"
          title="Keluar"
          className={`w-full min-h-12 rounded-xl text-[11px] font-semibold tracking-wide text-gray-500 flex items-center ${pick('justify-center', 'justify-start')} gap-2 hover:text-primary hover:bg-tint-soft px-1.5 cursor-pointer transition-colors group whitespace-nowrap`}
        >
          <LogOut className={`${pick('w-4 h-4', 'w-3.5 h-3.5')} group-hover:text-secondary transition-colors`} />
          {full && <span>Keluar</span>}
        </button>
      </div>
    </aside>
  );
}
