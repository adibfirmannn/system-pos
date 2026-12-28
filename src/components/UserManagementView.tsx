import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Search, 
  User, 
  Mail, 
  Lock, 
  Eye, 
  EyeOff, 
  Shield, 
  UserCheck, 
  UserX, 
  Loader2, 
  AlertCircle, 
  CheckCircle,
  X,
  Edit2
} from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { generateSalt, hashPassword } from '../utils/crypto';
import { SystemUser, Barber } from '../types';

interface UserManagementViewProps {
  barbers?: Barber[];
  onAddBarber: (barber: Barber) => Promise<void>;
  onUpdateBarber: (id: string, updates: Partial<Barber>) => Promise<void>;
  isOnline: boolean;
}

export default function UserManagementView({
  barbers = [],
  onAddBarber,
  onUpdateBarber,
  isOnline
}: UserManagementViewProps) {
  const [activeTab, setActiveTab] = useState<'staff' | 'barbers'>('staff');
  
  // Staff account states
  const [users, setUsers] = useState<SystemUser[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Staff Form states
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    nama_lengkap: '',
    role: 'Kasir/Front Desk' as SystemUser['role'],
    password: ''
  });
  const [showPassword, setShowPassword] = useState(false);

  // Barber states
  const [barberSearchTerm, setBarberSearchTerm] = useState('');
  const [isBarberDrawerOpen, setIsBarberDrawerOpen] = useState(false);
  const [editingBarber, setEditingBarber] = useState<Barber | null>(null);
  const [barberNameInput, setBarberNameInput] = useState('');
  const [barberCommissionInput, setBarberCommissionInput] = useState('0');

  const fetchUsers = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase
        .from('users')
        .select('id, email, username, nama_lengkap, role, is_active, created_at, updated_at')
        .order('role', { ascending: true })
        .order('nama_lengkap', { ascending: true });

      if (error) throw error;
      setUsers(data || []);
    } catch (err: any) {
      console.error('[UserManagement] Failed to fetch users:', err);
      setErrorMsg('Gagal memuat daftar pengguna dari server.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleToggleActive = async (userId: string, currentStatus: boolean) => {
    if (actionLoading) return;
    setActionLoading(userId);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const { error } = await supabase
        .from('users')
        .update({ is_active: !currentStatus })
        .eq('id', userId);

      if (error) throw error;
      
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, is_active: !currentStatus } : u));
      setSuccessMsg(`Status pengguna berhasil ${!currentStatus ? 'diaktifkan' : 'dinonaktifkan'}.`);
    } catch (err: any) {
      console.error('[UserManagement] Failed to update status:', err);
      setErrorMsg('Gagal memperbarui status aktif pengguna.');
    } finally {
      setActionLoading(null);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanUsername = formData.username.trim().toLowerCase();
    const cleanEmail = formData.email.trim().toLowerCase();

    if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      setErrorMsg('Username hanya boleh huruf kecil, angka, underscore, dan minimal 3-20 karakter.');
      return;
    }

    if (formData.password.length < 6) {
      setErrorMsg('Password minimal harus 6 karakter.');
      return;
    }

    setActionLoading('submit');

    try {
      const salt = generateSalt();
      const hash = await hashPassword(formData.password, salt);

      const newUser = {
        id: crypto.randomUUID(),
        username: cleanUsername,
        email: cleanEmail,
        nama_lengkap: formData.nama_lengkap.trim(),
        role: formData.role,
        password_salt: salt,
        password_hash: hash,
        is_active: true
      };

      const { error } = await supabase
        .from('users')
        .insert(newUser);

      if (error) {
        if (error.message.includes('unique') || error.code === '23505') {
          throw new Error('Username atau Email sudah terdaftar di sistem.');
        }
        throw error;
      }

      setSuccessMsg(`Akun staff baru "${formData.nama_lengkap}" berhasil terdaftar.`);
      setIsDrawerOpen(false);
      
      setFormData({
        username: '',
        email: '',
        nama_lengkap: '',
        role: 'Kasir/Front Desk',
        password: ''
      });
      setShowPassword(false);
      
      fetchUsers();
    } catch (err: any) {
      console.error('[UserManagement] Registration failed:', err);
      setErrorMsg(err.message || 'Gagal mendaftarkan staff baru. Periksa koneksi internet Anda.');
    } finally {
      setActionLoading(null);
    }
  };

  // Barber event handlers
  const handleBarberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const name = barberNameInput.trim();
    if (name.length < 2) {
      setErrorMsg('Nama kapster minimal 2 karakter.');
      return;
    }

    const commissionRate = Number(barberCommissionInput);
    if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
      setErrorMsg('Komisi harus angka 0 sampai 100 (persen).');
      return;
    }

    setActionLoading('barber-submit');
    try {
      if (editingBarber) {
        await onUpdateBarber(editingBarber.id, { nama: name, commission_rate: commissionRate });
        setSuccessMsg(`Data kapster "${name}" berhasil diperbarui (komisi ${commissionRate}%).`);
      } else {
        const newBarber: Barber = {
          id: crypto.randomUUID(),
          nama: name,
          is_active: true,
          commission_rate: commissionRate
        };
        await onAddBarber(newBarber);
        setSuccessMsg(`Kapster baru "${name}" berhasil didaftarkan.`);
      }
      setIsBarberDrawerOpen(false);
      setBarberNameInput('');
      setBarberCommissionInput('0');
      setEditingBarber(null);
    } catch (err: any) {
      console.error('[UserManagement] Barber submit failed:', err);
      setErrorMsg(err.message || 'Gagal menyimpan data kapster.');
    } finally {
      setActionLoading(null);
    }
  };

  const handleToggleBarberActive = async (barber: Barber) => {
    if (actionLoading) return;
    setActionLoading(barber.id);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const nextStatus = !barber.is_active;
      await onUpdateBarber(barber.id, { is_active: nextStatus });
      setSuccessMsg(`Status kapster "${barber.nama}" berhasil ${nextStatus ? 'diaktifkan' : 'dinonaktifkan'}.`);
    } catch (err: any) {
      console.error('[UserManagement] Failed to update barber status:', err);
      setErrorMsg('Gagal memperbarui status aktif kapster.');
    } finally {
      setActionLoading(null);
    }
  };

  const filteredUsers = users.filter(u => {
    const searchLower = searchTerm.toLowerCase();
    return (
      u.nama_lengkap.toLowerCase().includes(searchLower) ||
      (u.username && u.username.toLowerCase().includes(searchLower)) ||
      u.email.toLowerCase().includes(searchLower)
    );
  });

  const filteredBarbers = barbers.filter(t =>
    t.nama.toLowerCase().includes(barberSearchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6 font-sans" id="user-management-view">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white rounded-2xl p-5 shadow-premium-sm border border-line">
        <div>
          <h2 className="text-lg font-bold text-ink-soft tracking-tight">User Management &amp; Roles</h2>
          <p className="text-[11px] text-zinc-500 font-medium mt-0.5">Create staff accounts, allocate RBAC permissions, and manage terminal operators.</p>
        </div>
        <button 
          onClick={() => {
            setErrorMsg(null);
            setSuccessMsg(null);
            if (activeTab === 'staff') {
              setIsDrawerOpen(true);
            } else {
              setEditingBarber(null);
              setBarberNameInput('');
              setBarberCommissionInput('0');
              setIsBarberDrawerOpen(true);
            }
          }}
          className="bg-muted text-white hover:bg-ink-soft hover:shadow-premium-md transition-all font-bold px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-premium-sm text-xs cursor-pointer min-h-12"
        >
          <Plus className="w-4 h-4" />
          {activeTab === 'staff' ? 'Add Staff Account' : 'Tambah Kapster'}
        </button>
      </div>

      {/* Tabs selection */}
      <div className="flex gap-2 border-b border-line pb-px">
        <button
          onClick={() => {
            setErrorMsg(null);
            setSuccessMsg(null);
            setActiveTab('staff');
          }}
          className={`min-h-12 flex items-end pb-2.5 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer ${
            activeTab === 'staff'
              ? 'border-muted text-muted'
              : 'border-transparent text-zinc-500 hover:text-ink-soft'
          }`}
        >
          Akun Staff System
        </button>
        <button
          onClick={() => {
            setErrorMsg(null);
            setSuccessMsg(null);
            setActiveTab('barbers');
          }}
          className={`min-h-12 flex items-end pb-2.5 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer ${
            activeTab === 'barbers'
              ? 'border-muted text-muted'
              : 'border-transparent text-zinc-500 hover:text-ink-soft'
          }`}
        >
          Daftar Kapster
        </button>
      </div>

      {/* Success/Error Alerts */}
      {successMsg && (
        <div className="bg-[#EDF6F2] border border-[#C2DDD0] rounded-xl p-4 flex items-start gap-3 text-xs font-bold text-[#244A3A] animate-fade-in">
          <CheckCircle className="w-4.5 h-4.5 text-emerald-600 flex-shrink-0 mt-0.5" />
          <p>{successMsg}</p>
        </div>
      )}

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3 text-xs font-bold text-rose-950 animate-fade-in">
          <AlertCircle className="w-4.5 h-4.5 text-rose-600 flex-shrink-0 mt-0.5" />
          <p>{errorMsg}</p>
        </div>
      )}

      {/* Main Table Card */}
      <div className="bg-white border border-line rounded-2xl shadow-premium-md overflow-hidden">
        {activeTab === 'staff' ? (
          <>
            {/* Search Toolbar */}
            <div className="p-4 border-b border-line bg-tint/20 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative w-full max-w-sm">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted">
                  <Search className="w-3.5 h-3.5" />
                </span>
                <input 
                  type="text"
                  placeholder="Cari staff berdasarkan nama, username, email..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full h-12 bg-white border border-line rounded-xl py-2 pl-9 pr-4 text-xs font-semibold text-ink-soft focus:outline-none focus:border-muted placeholder:text-zinc-350"
                />
              </div>
              <span className="text-[10px] font-bold text-ink-soft font-mono bg-tint px-3 py-1.5 rounded-xl border border-line/50 flex-shrink-0">
                Total: {filteredUsers.length} Staff Terdaftar
              </span>
            </div>

            {/* Table list */}
            <div className="overflow-x-auto">
              {isLoading ? (
                <div className="py-20 flex flex-col items-center justify-center text-zinc-400 gap-3">
                  <Loader2 className="w-6 h-6 text-muted animate-spin" />
                  <span className="text-xs font-bold">Memuat data staff...</span>
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-tint/10 border-b border-line text-zinc-400">
                      <th className="py-3.5 px-5 text-[10px] font-bold uppercase tracking-wider">Nama Lengkap</th>
                      <th className="hidden xl:table-cell py-3.5 px-5 text-[10px] font-bold uppercase tracking-wider">Username</th>
                      <th className="hidden xl:table-cell py-3.5 px-5 text-[10px] font-bold uppercase tracking-wider">Email Address</th>
                      <th className="py-3.5 px-5 text-[10px] font-bold uppercase tracking-wider">Role RBAC</th>
                      <th className="py-3.5 px-5 text-[10px] font-bold uppercase tracking-wider">Status</th>
                      <th className="py-3.5 px-5 text-[10px] font-bold uppercase tracking-wider text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/30">
                    {filteredUsers.length > 0 ? (
                      filteredUsers.map((user) => (
                        <tr key={user.id} className="hover:bg-tint/10 transition-colors">
                          <td className="py-4 px-5">
                            <div className="flex items-center gap-3">
                              <div className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shadow-premium-sm ${
                                user.role === 'Owner/Manager' ? 'bg-ink text-white border border-black/10' : 'bg-tint text-muted border border-line-strong/50'
                              }`}>
                                {user.nama_lengkap.charAt(0)}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-ink-soft">{user.nama_lengkap}</p>
                                {/* Di bawah xl kolom Username & Email disembunyikan, jadi tampil di sini */}
                                <p className="xl:hidden text-[11px] font-semibold text-zinc-500 font-mono">@{user.username || 'n/a'}</p>
                                <p className="xl:hidden text-[11px] font-semibold text-zinc-500 break-all">{user.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="hidden xl:table-cell py-4 px-5 text-xs font-semibold text-zinc-500 font-mono">
                            @{user.username || 'n/a'}
                          </td>
                          <td className="hidden xl:table-cell py-4 px-5 text-xs font-semibold text-zinc-500">
                            {user.email}
                          </td>
                          <td className="py-4 px-5">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[9px] font-bold tracking-wider uppercase border ${
                              user.role === 'Owner/Manager' 
                                ? 'bg-ink text-white border-transparent shadow-premium-sm' 
                                : 'bg-zinc-55 text-zinc-600 border-zinc-200 bg-zinc-50'
                            }`}>
                              <Shield className="w-3 h-3" />
                              {user.role}
                            </span>
                          </td>
                          <td className="py-4 px-5">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[9px] font-bold border ${
                              user.is_active ? 'bg-[#EDF6F2] text-[#244A3A] border-[#D2E3DB]' : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}>
                              {user.is_active ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </td>
                          <td className="py-4 px-5 text-right">
                            {user.id === 'e0000000-0000-0000-0000-000000000001' ? (
                              <span className="text-[10px] text-zinc-400 font-bold italic">Akun Utama Locked</span>
                            ) : (
                              <button
                                onClick={() => handleToggleActive(user.id, user.is_active)}
                                disabled={actionLoading !== null}
                                className={`min-h-12 px-3 py-1 text-xs font-bold hover:underline cursor-pointer flex items-center gap-1 ml-auto bg-transparent border-none ${
                                  user.is_active
                                    ? 'text-rose-600 hover:text-[#C85C5C]'
                                    : 'text-emerald-600 hover:text-emerald-800'
                                }`}
                              >
                                {actionLoading === user.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : user.is_active ? (
                                  <>
                                    <UserX className="w-3.5 h-3.5" />
                                    Deactivate
                                  </>
                                ) : (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5" />
                                    Activate
                                  </>
                                )}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs text-zinc-400 font-semibold">
                          Tidak ditemukan hasil yang cocok dengan pencarian.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </>
        ) : (
          <>
            {/* Barber Search Toolbar */}
            <div className="p-4 border-b border-line bg-tint/20 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative w-full max-w-sm">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted">
                  <Search className="w-3.5 h-3.5" />
                </span>
                <input 
                  type="text"
                  placeholder="Cari kapster berdasarkan nama..."
                  value={barberSearchTerm}
                  onChange={(e) => setBarberSearchTerm(e.target.value)}
                  className="w-full h-12 bg-white border border-line rounded-xl py-2 pl-9 pr-4 text-xs font-semibold text-ink-soft focus:outline-none focus:border-muted placeholder:text-zinc-350"
                />
              </div>
              <span className="text-[10px] font-bold text-ink-soft font-mono bg-tint px-3 py-1.5 rounded-xl border border-line/50 flex-shrink-0">
                Total: {filteredBarbers.length} Kapster Terdaftar
              </span>
            </div>

            {/* Barber Table list */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-tint/10 border-b border-line text-zinc-400">
                    <th className="py-3.5 px-5 text-[10px] font-bold uppercase tracking-wider">Nama Kapster</th>
                    <th className="py-3.5 px-5 text-[10px] font-bold uppercase tracking-wider">Komisi</th>
                    <th className="py-3.5 px-5 text-[10px] font-bold uppercase tracking-wider">Status Agenda</th>
                    <th className="py-3.5 px-5 text-[10px] font-bold uppercase tracking-wider text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/30">
                  {filteredBarbers.length > 0 ? (
                    filteredBarbers.map((barber) => (
                      <tr key={barber.id} className="hover:bg-tint/10 transition-colors">
                        <td className="py-4 px-5">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-tint text-muted border border-line flex items-center justify-center text-xs font-bold shadow-premium-sm">
                              {barber.nama.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="text-xs font-bold text-ink-soft">{barber.nama}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-5 text-xs font-bold text-ink-soft font-mono" data-testid="barber-commission-rate">
                          {Number(barber.commission_rate ?? 0)}%
                        </td>
                        <td className="py-4 px-5">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[9px] font-bold border ${
                            barber.is_active ? 'bg-[#EDF6F2] text-[#244A3A] border-[#D2E3DB]' : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}>
                            {barber.is_active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="py-4 px-5 text-right">
                          <div className="flex items-center justify-end gap-3.5">
                            <button
                              onClick={() => {
                                setEditingBarber(barber);
                                setBarberNameInput(barber.nama);
                                setBarberCommissionInput(String(Number(barber.commission_rate ?? 0)));
                                setErrorMsg(null);
                                setSuccessMsg(null);
                                setIsBarberDrawerOpen(true);
                              }}
                              className="text-stone-500 hover:text-ink-soft flex items-center gap-1 text-xs font-bold bg-transparent border-none cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              onClick={() => handleToggleBarberActive(barber)}
                              disabled={actionLoading !== null}
                              className={`min-h-12 px-3 py-1 text-xs font-bold hover:underline cursor-pointer flex items-center gap-1 bg-transparent border-none ${
                                barber.is_active
                                  ? 'text-rose-600 hover:text-[#C85C5C]'
                                  : 'text-emerald-600 hover:text-emerald-800'
                              }`}
                            >
                              {actionLoading === barber.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : barber.is_active ? (
                                <>
                                  <UserX className="w-3.5 h-3.5" />
                                  Deactivate
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  Activate
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={3} className="py-8 text-center text-xs text-zinc-400 font-semibold">
                        Tidak ditemukan hasil kapster yang cocok dengan pencarian.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Staff Register Side-Drawer Overlay */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div 
            className="absolute inset-0 bg-stone-900/20 backdrop-blur-xs transition-opacity" 
            onClick={() => setIsDrawerOpen(false)}
          />

          <div className="relative w-full max-w-[460px] h-full bg-white shadow-premium-lg flex flex-col border-l border-line rounded-l-3xl overflow-hidden">
            {/* Header */}
            <div className="px-8 py-6 border-b border-line flex justify-between items-center bg-tint/20">
              <h3 className="text-base font-bold text-ink-soft flex items-center gap-2">
                <User className="w-5 h-5 text-muted" />
                Register Staff Account
              </h3>
              <button 
                onClick={() => setIsDrawerOpen(false)}
                className="text-zinc-400 hover:text-ink-soft p-1.5 rounded-full hover:bg-tint transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleFormSubmit} className="flex-grow flex flex-col justify-between overflow-hidden">
              <div className="px-8 py-6 overflow-y-auto space-y-5 flex-1 text-xs">
                <p className="text-xs font-semibold text-zinc-500">
                  Daftarkan staff baru ke database local POS. Akun akan terbuat dengan unique salt dan hashed password via PBKDF2 secara instan.
                </p>

                {/* Nama Lengkap */}
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider">Nama Lengkap Staff *</label>
                  <input 
                    type="text" 
                    name="nama_lengkap"
                    required
                    value={formData.nama_lengkap}
                    onChange={handleInputChange}
                    placeholder="Contoh: Aiko Tanaka"
                    className="w-full px-4 py-3 bg-tint-soft border border-line rounded-xl text-xs font-semibold text-ink-soft focus:outline-none focus:ring-2 focus:ring-muted/20 focus:border-muted shadow-premium-sm transition-all"
                  />
                </div>

                {/* Username */}
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider">Username Login *</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-400 text-xs font-bold">@</span>
                    <input 
                      type="text" 
                      name="username"
                      required
                      value={formData.username}
                      onChange={handleInputChange}
                      placeholder="aikotanaka"
                      className="w-full pl-8 pr-4 py-3 bg-tint-soft border border-line rounded-xl text-xs font-semibold text-ink-soft focus:outline-none focus:ring-2 focus:ring-muted/20 focus:border-muted shadow-premium-sm transition-all"
                    />
                  </div>
                  <span className="text-[10px] text-zinc-400 font-bold block mt-1">Gunakan huruf kecil, angka, dan underscore saja.</span>
                </div>

                {/* Email */}
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider">Email Address *</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted">
                      <Mail className="w-3.5 h-3.5" />
                    </span>
                    <input 
                      type="email" 
                      name="email"
                      required
                      value={formData.email}
                      onChange={handleInputChange}
                      placeholder="aiko@fenina.com"
                      className="w-full pl-10 pr-4 py-3 bg-tint-soft border border-line rounded-xl text-xs font-semibold text-ink-soft focus:outline-none focus:ring-2 focus:ring-muted/20 focus:border-muted shadow-premium-sm transition-all"
                    />
                  </div>
                </div>

                {/* RBAC Role Selection */}
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider">Role Otorisasi (RBAC) *</label>
                  <select 
                    name="role"
                    value={formData.role}
                    onChange={handleInputChange}
                    className="w-full px-4 py-3 bg-tint-soft border border-line rounded-xl text-xs font-semibold text-ink-soft focus:outline-none focus:ring-2 focus:ring-muted/20 focus:border-muted shadow-premium-sm transition-all cursor-pointer"
                  >
                    <option value="Kasir/Front Desk">Kasir/Front Desk (Operasional POS)</option>
                    <option value="Owner/Manager">Owner/Manager (Full Analytics & Admin)</option>
                  </select>
                </div>

                {/* Password */}
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider">Password Kredensial *</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400">
                      <Lock className="w-3.5 h-3.5 text-muted" />
                    </span>
                    <input 
                      type={showPassword ? 'text' : 'password'} 
                      name="password"
                      required
                      value={formData.password}
                      onChange={handleInputChange}
                      placeholder="Minimal 6 karakter..."
                      className="w-full pl-10 pr-10 py-3 bg-tint-soft border border-line rounded-xl text-xs font-semibold text-ink-soft focus:outline-none focus:ring-2 focus:ring-muted/20 focus:border-muted shadow-premium-sm transition-all"
                    />
                    <button 
                      type="button" 
                      onClick={() => setShowPassword(!showPassword)}
                      tabIndex={-1}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-ink-soft cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="px-8 py-6 border-t border-line bg-tint/20 flex justify-end gap-3.5">
                <button 
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-[10px] text-zinc-500 border border-line hover:bg-zinc-100 transition-colors"
                >
                  Batal
                </button>
                <button 
                  type="submit"
                  disabled={actionLoading === 'submit'}
                  className={`px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-[10px] text-white transition-all cursor-pointer bg-muted hover:bg-ink-soft shadow-premium-sm hover:shadow-premium-md`}
                >
                  {actionLoading === 'submit' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Mendaftarkan...
                    </>
                  ) : (
                    'Daftarkan Staff'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barber Side-Drawer Overlay */}
      {isBarberDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div 
            className="absolute inset-0 bg-stone-900/20 backdrop-blur-xs transition-opacity" 
            onClick={() => setIsBarberDrawerOpen(false)}
          />

          <div className="relative w-full max-w-[460px] h-full bg-white shadow-premium-lg flex flex-col border-l border-line rounded-l-3xl overflow-hidden">
            {/* Header */}
            <div className="px-8 py-6 border-b border-line flex justify-between items-center bg-tint/20">
              <h3 className="text-base font-bold text-ink-soft flex items-center gap-2">
                <User className="w-5 h-5 text-muted" />
                {editingBarber ? 'Ubah Kapster' : 'Daftarkan Kapster'}
              </h3>
              <button 
                onClick={() => setIsBarberDrawerOpen(false)}
                className="text-zinc-400 hover:text-ink-soft p-1.5 rounded-full hover:bg-tint transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleBarberSubmit} className="flex-grow flex flex-col justify-between overflow-hidden">
              <div className="px-8 py-6 overflow-y-auto space-y-5 flex-1 text-xs">
                <p className="text-xs font-semibold text-zinc-500">
                  {editingBarber 
                    ? 'Ubah nama kapster untuk ditampilkan pada jadwal booking dan struk thermal.' 
                    : 'Daftarkan kapster baru untuk penjadwalan layanan barbershop.'}
                </p>

                {/* Nama Lengkap */}
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider">Nama Kapster *</label>
                  <input 
                    type="text" 
                    required
                    value={barberNameInput}
                    onChange={(e) => setBarberNameInput(e.target.value)}
                    placeholder="Contoh: Aiko"
                    className="w-full px-4 py-3 bg-tint-soft border border-line rounded-xl text-xs font-semibold text-ink-soft focus:outline-none focus:ring-2 focus:ring-muted/20 focus:border-muted shadow-premium-sm transition-all"
                  />
                </div>

                {/* Komisi */}
                <div className="space-y-1.5">
                  <label htmlFor="barber-commission" className="block text-[10px] font-bold text-ink-soft uppercase tracking-wider">Komisi (%) *</label>
                  <div className="relative">
                    <input
                      id="barber-commission"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={100}
                      step="0.5"
                      required
                      value={barberCommissionInput}
                      onChange={(e) => setBarberCommissionInput(e.target.value)}
                      className="w-full h-12 pl-4 pr-10 bg-tint-soft border border-line rounded-xl text-xs font-semibold text-ink-soft focus:outline-none focus:ring-2 focus:ring-muted/20 focus:border-muted shadow-premium-sm transition-all"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-muted">%</span>
                  </div>
                  <p className="text-[10px] text-zinc-500">
                    Dihitung dari harga layanan × qty sebelum diskon. Perubahan persen hanya berlaku untuk transaksi berikutnya.
                  </p>
                </div>
              </div>

              {/* Footer */}
              <div className="px-8 py-6 border-t border-line bg-tint/20 flex justify-end gap-3.5">
                <button 
                  type="button"
                  onClick={() => setIsBarberDrawerOpen(false)}
                  className="px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-[10px] text-zinc-500 border border-line hover:bg-zinc-100 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button 
                  type="submit"
                  disabled={actionLoading === 'barber-submit'}
                  className="px-5 py-2.5 rounded-xl font-bold uppercase tracking-wider text-[10px] text-white transition-all cursor-pointer bg-muted hover:bg-ink-soft shadow-premium-sm hover:shadow-premium-md"
                >
                  {actionLoading === 'barber-submit' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                      Menyimpan...
                    </>
                  ) : (
                    'Simpan Kapster'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
