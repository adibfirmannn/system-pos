import React, { useState } from 'react';
import { 
  Lock, 
  Mail, 
  ArrowRight, 
  AlertCircle,
  Eye,
  EyeOff,
  WifiOff,
  Loader2
} from 'lucide-react';

interface LoginViewProps {
  onLogin: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
}

export default function LoginView({ onLogin }: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Detect offline connection status for offline banner
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    setErrorMessage(null);
    setIsLoading(true);

    try {
      const result = await onLogin(email.trim(), password);
      if (!result.success) {
        setErrorMessage(result.error || 'Login gagal. Coba lagi.');
      }
    } catch (err) {
      setErrorMessage('Terjadi kesalahan tidak terduga. Silakan coba lagi.');
      console.error('[LoginView] Unhandled error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div 
      className="min-h-screen flex items-center justify-center p-4 antialiased font-sans relative overflow-hidden bg-background" 
      id="login-view"
    >
      {/* Split Card Container */}
      <div className="w-full max-w-[840px] bg-white rounded-[32px] shadow-[0_20px_50px_rgba(0,0,0,0.12)] border border-line flex flex-col md:grid md:grid-cols-[1.15fr_0.85fr] relative overflow-hidden z-10 anim-zoom-in">
        
        {/* Left Side: Login Form */}
        <div className="p-8 md:p-12 flex flex-col justify-center">
          
          {/* Icon & Branding Header */}
          <div className="flex flex-col items-start mb-8 text-left">
            <img
              src="/brand/logo-mark.png"
              alt="Black Barber"
              className="w-14 h-14 rounded-full mb-4"
            />
            
            <h1 className="text-3xl font-extrabold text-zinc-900 tracking-tight leading-none">Black Barber</h1>
            <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mt-2">
              Barbershop Management System
            </p>
          </div>

          {/* Offline Banner */}
          {isOffline && (
            <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2.5">
              <WifiOff className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="text-left">
                <p className="text-xs font-semibold text-amber-800">Mode Offline Terdeteksi</p>
                <p className="text-[10px] text-amber-700 leading-relaxed mt-0.5">
                  Login diverifikasi secara lokal menggunakan data yang tersimpan di perangkat ini.
                </p>
              </div>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleLogin} className="flex flex-col gap-4">
            
            {/* Email Input */}
            <div className="flex flex-col gap-1.5 text-left">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider" htmlFor="login-email">
                Email Address
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400">
                  <Mail className="w-4 h-4" />
                </span>
                <input 
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setErrorMessage(null); }}
                  placeholder="owner@fenina.com"
                  disabled={isLoading}
                  className="w-full h-12 bg-tint-soft border border-zinc-200 rounded-xl py-3 pl-10 pr-4 text-xs font-semibold text-zinc-800 focus:outline-none focus:border-secondary focus:ring-2 focus:ring-[rgba(0,0,0,0.08)] transition-all disabled:opacity-60 disabled:cursor-not-allowed placeholder:text-zinc-300"
                />
              </div>
            </div>

            {/* Password Input */}
            <div className="flex flex-col gap-1.5 text-left">
              <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider" htmlFor="login-password">
                Password
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400">
                  <Lock className="w-4 h-4" />
                </span>
                <input 
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setErrorMessage(null); }}
                  placeholder="••••••••••••"
                  disabled={isLoading}
                  className="w-full h-12 bg-tint-soft border border-zinc-200 rounded-xl py-3 pl-10 pr-10 text-xs font-semibold text-zinc-800 focus:outline-none focus:border-secondary focus:ring-2 focus:ring-[rgba(0,0,0,0.08)] transition-all disabled:opacity-60 disabled:cursor-not-allowed placeholder:text-zinc-300"
                />
                <button 
                  type="button" 
                  onClick={() => setShowPassword(!showPassword)}
                  tabIndex={-1}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute right-0 top-1/2 -translate-y-1/2 w-12 h-12 flex items-center justify-center text-zinc-400 hover:text-secondary transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Error Message */}
            {errorMessage && (
              <div className="bg-rose-50 border border-rose-100 rounded-xl p-3.5 flex items-start gap-2.5 text-left">
                <AlertCircle className="text-rose-500 w-4 h-4 flex-shrink-0 mt-0.5" />
                <p className="text-rose-700 text-xs font-semibold leading-relaxed">{errorMessage}</p>
              </div>
            )}

            {/* Submit Button */}
            <button 
              id="login-submit-btn"
              type="submit"
              disabled={isLoading || !email || !password}
              className="w-full bg-secondary text-white font-bold text-xs h-12 rounded-xl hover:bg-primary transition-all shadow-[0_4px_16px_rgba(0,0,0,0.25)] hover:shadow-[0_6px_22px_rgba(0,0,0,0.35)] flex justify-center items-center gap-2 mt-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none hover:-translate-y-0.5 active:translate-y-0 uppercase tracking-widest"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {isOffline ? 'Memverifikasi Offline...' : 'Memverifikasi...'}
                </>
              ) : (
                <>
                  Masuk
                  <ArrowRight className="w-4.5 h-4.5" />
                </>
              )}
            </button>
          </form>

          {/* Security note */}
          <div className="flex items-center justify-center gap-1 mt-8 select-none text-zinc-400 text-[9px] font-medium font-sans">
            <span>🔒 Dilindungi Supabase Auth + AES-GCM Offline Encryption</span>
          </div>
        </div>

        {/* Right Side: panel brand — pola alat cukur dan teks ajakan */}
        <div className="hidden md:flex flex-col justify-between relative bg-brand-black overflow-hidden p-10 text-white">
          {/* Pola alat cukur */}
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{ backgroundImage: 'url(/brand/barber-pattern.svg)', backgroundSize: '180px 180px' }}
          />
          {/* Cahaya lembut dari atas */}
          <div aria-hidden="true" className="absolute inset-0 bg-linear-to-b from-white/10 via-transparent to-black/60" />
          <p className="relative text-[10px] font-bold uppercase tracking-[0.3em] text-white/60">
            Black Barber
          </p>

          <div className="relative space-y-4">
            <h2 className="text-3xl lg:text-4xl font-extrabold leading-[1.1] tracking-tight">
              Antre rapi,<br />hasil rapi.
            </h2>
            <p className="text-xs text-white/60 leading-relaxed max-w-[15rem]">
              Kelola antrean, kasir, dan komisi kapster tanpa buku catatan.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {['Antrean', 'Kasir', 'Komisi'].map((tag) => (
                <span key={tag} className="text-[10px] font-bold uppercase tracking-wider border border-white/25 rounded-full px-3 py-1 text-white/80">
                  {tag}
                </span>
              ))}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
