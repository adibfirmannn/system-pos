import { 
  BarChart2, 
  ShoppingBag, 
  Users, 
  Bookmark, 
  Calendar, 
  Settings, 
  Plus, 
  User, 
  LogOut,
  LayoutDashboard,
  ChevronRight,
  Armchair,
  History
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
  // Navigation tabs - filtered based on RBAC rules!
  const navItems = [
    ...(userRole === 'Owner/Manager' ? [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }] : []),
    ...(userRole !== 'Kapster' ? [{ id: 'pos', label: 'Terminal POS', icon: ShoppingBag }] : []),
    ...(userRole !== 'Kapster' ? [{ id: 'queue', label: 'Antrean Walk-in', icon: Armchair }] : []),
    { id: 'customers', label: 'Basis Data Pelanggan', icon: Users },
    { id: 'catalog', label: 'Katalog Layanan', icon: Bookmark },
    ...(userRole !== 'Kapster' ? [{ id: 'history', label: 'Riwayat', icon: History }] : []),
    { id: 'appointments', label: 'Matriks Janji Temu', icon: Calendar },
    ...(userRole === 'Owner/Manager' ? [{ id: 'users', label: 'Manajemen Pengguna', icon: Users }] : []),
    { id: 'settings', label: 'Pengaturan & Sinkronisasi', icon: Settings },
  ];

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
            aria-label="Pemesanan POS Cepat"
            title="Pemesanan POS Cepat"
            className={`w-full min-h-12 bg-secondary text-white hover:bg-primary transition-all duration-200 rounded-full py-2.5 ${pick('px-0', 'px-4')} flex justify-center items-center gap-2 font-bold cursor-pointer text-xs shadow-[0_4px_14px_rgba(0,0,0,0.30)] hover:shadow-[0_6px_20px_rgba(0,0,0,0.40)] hover:-translate-y-0.5 active:translate-y-0 uppercase tracking-wider whitespace-nowrap`}
          >
            <Plus className={`${pick('w-4 h-4', 'w-3.5 h-3.5')} flex-shrink-0`} />
            {full && <span>Pemesanan POS Cepat</span>}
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
        {navItems.map((item) => {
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
          aria-label="Sistem Keluar"
          title="Sistem Keluar"
          className={`w-full min-h-12 rounded-xl text-[11px] font-semibold tracking-wide text-gray-500 flex items-center ${pick('justify-center', 'justify-start')} gap-2 hover:text-primary hover:bg-tint-soft px-1.5 cursor-pointer transition-colors group whitespace-nowrap`}
        >
          <LogOut className={`${pick('w-4 h-4', 'w-3.5 h-3.5')} group-hover:text-secondary transition-colors`} />
          {full && <span>Sistem Keluar</span>}
        </button>
      </div>
    </aside>
  );
}
