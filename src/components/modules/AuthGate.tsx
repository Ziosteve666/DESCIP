import React, { useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Clock, Eye, EyeOff, Globe, KeyRound, Lock, Mail, MapPin, Moon, ShieldAlert, Sun, User } from 'lucide-react';
import { tDict } from '../../i18n/translations';
import { Language, ThemeMode, UserAccount } from '../../types/domain';
import { LiquidButton } from '../ui/MotionPrimitives';
import { LOCAL_DEMO } from '../../services/runtimeMode';
import { DescipLogo, RecipeImage, UserAvatarBadge } from '../ui/IngredientIllustration';

interface AuthGateProps {
  users: UserAccount[];
  blockedUser: UserAccount | null;
  lang: Language;
  theme: ThemeMode;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onLogin: (email: string, password: string) => void;
  onRegister: (name: string, email: string, password: string, location: string) => void;
  onQuickDemoLogin: (user: UserAccount) => void;
  onClearBlocked: () => void;
  onToast: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
  /** Connected builds: a status card shown in place of the form (checking, unavailable, recovery). */
  notice?: AuthGateNotice | null;
  /** Connected builds: password reset request; return false when no reset was sent. */
  onForgot?: (email: string) => boolean;
  /** Connected builds: finish a reset with the emailed code; true when the new password is set. */
  onResetPassword?: (email: string, code: string, newPassword: string) => Promise<boolean>;
  busy?: boolean;
}

export interface AuthGateNotice {
  title: string;
  desc: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  users,
  blockedUser,
  lang,
  theme,
  onToggleLang,
  onToggleTheme,
  onLogin,
  onRegister,
  onQuickDemoLogin,
  onClearBlocked,
  onToast,
  notice = null,
  onForgot,
  onResetPassword,
  busy = false,
}) => {
  const t = tDict(lang);
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  // No prefilled credentials; demo accounts are reached through the dev-only quick switcher.
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [location, setLocation] = useState('Jakarta, Indonesia');
  const [forgotSent, setForgotSent] = useState(false);
  const [resetCode, setResetCode] = useState('');
  // Code entry exists only in connected builds, after a reset email was requested.
  const codeStep = mode === 'forgot' && forgotSent && !!onResetPassword;
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (mode === 'login') {
      if (!email.trim() || !password.trim()) {
        onToast('error', lang === 'id' ? 'Lengkapi email & kata sandi' : 'Enter email & password');
        return;
      }
      onLogin(email.trim(), password);
    } else if (mode === 'register') {
      if (!name.trim() || !email.trim() || password.length < 4) {
        onToast('error', lang === 'id' ? 'Nama, email, dan sandi min. 4 karakter wajib diisi' : 'Name, email, and password (4+ chars) are required');
        return;
      }
      onRegister(name.trim(), email.trim(), password, location.trim() || 'Indonesia');
      setMode('login');
    } else {
      if (!email.trim()) {
        onToast('error', lang === 'id' ? 'Masukkan alamat email Anda' : 'Enter your email address');
        return;
      }
      if (codeStep && onResetPassword) {
        if (!/^[0-9]{6,10}$/.test(resetCode.trim()) || password.length < 8) {
          onToast('error', lang === 'id' ? 'Masukkan kode dari email dan sandi baru min. 8 karakter' : 'Enter the emailed code and a new password (8+ chars)');
          return;
        }
        void onResetPassword(email.trim(), resetCode.trim(), password).then((done) => {
          if (!done) return;
          setForgotSent(false);
          setResetCode('');
          setPassword('');
          setMode('login');
        });
        return;
      }
      if (onForgot) {
        if (onForgot(email.trim())) setForgotSent(true);
        return;
      }
      setForgotSent(true);
      onToast('info', t.auth.resetSent);
    }
  };

  const renderBlockedState = (user: UserAccount) => {
    const map = {
      pending: {
        icon: Clock,
        title: t.auth.pendingTitle,
        desc: t.auth.pendingDesc,
        accent: 'bg-[#E7B78A]/25 text-[#8E5331] dark:text-[#E7B78A]',
      },
      rejected: {
        icon: ShieldAlert,
        title: t.auth.rejectedTitle,
        desc: t.auth.rejectedDesc,
        accent: 'bg-[#C65243]/15 text-[#C65243]',
      },
      suspended: {
        icon: AlertTriangle,
        title: t.auth.suspendedTitle,
        desc: t.auth.suspendedDesc,
        accent: 'bg-[#C65243]/15 text-[#C65243]',
      },
      approved: {
        icon: CheckCircle2,
        title: 'Approved',
        desc: '',
        accent: '',
      },
    }[user.status];

    const StatusIcon = map.icon;

    return (
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="p-8 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 shadow-xl space-y-6"
      >
        <div className="flex items-center gap-4">
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${map.accent}`}>
            <StatusIcon className="w-7 h-7" />
          </div>
          <div>
            <p className="text-xs font-medium text-[#586B5E] dark:text-[#A1B3A6]">{user.email}</p>
            <h2 className="text-xl font-semibold text-[#304B3B] dark:text-[#EDF2EC]">{map.title}</h2>
          </div>
        </div>
        <p className="text-sm leading-relaxed text-[#586B5E] dark:text-[#A1B3A6]">{map.desc}</p>
        <LiquidButton variant="primary" onClick={onClearBlocked} className="w-full">
          {t.common.back}
        </LiquidButton>
      </motion.div>
    );
  };

  const renderNotice = (n: AuthGateNotice) => (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-8 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 shadow-xl space-y-6"
      role="status"
    >
      <div className="flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl flex items-center justify-center bg-[#DDE7D5]/60 dark:bg-[#24342B] text-[#304B3B] dark:text-[#DDE7D5]">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-semibold text-[#304B3B] dark:text-[#EDF2EC]">{n.title}</h2>
      </div>
      <p className="text-sm leading-relaxed text-[#586B5E] dark:text-[#A1B3A6]">{n.desc}</p>
      {n.actionLabel && n.onAction && (
        <LiquidButton variant="primary" onClick={n.onAction} className="w-full">
          {n.actionLabel}
        </LiquidButton>
      )}
    </motion.div>
  );

  return (
    <div className="min-h-screen bg-[#FAF8F2] dark:bg-[#111914] flex flex-col justify-between p-4 sm:p-8">
      {/* Top utility bar */}
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <DescipLogo size={40} />
          <span className="font-display text-xl font-semibold text-[#304B3B] dark:text-[#EDF2EC]">Descip</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[40px] px-3 rounded-xl border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-xs font-semibold flex items-center gap-1.5 text-[#304B3B] dark:text-[#EDF2EC] hover:bg-[#DDE7D5]/50 dark:hover:bg-[#24342B]"
          >
            <Globe className="w-3.5 h-3.5" />
            {lang.toUpperCase()}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={lang === 'id' ? 'Ganti tema' : 'Toggle theme'}
            className="min-h-[40px] min-w-[40px] rounded-xl border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 flex items-center justify-center text-[#304B3B] dark:text-[#EDF2EC] hover:bg-[#DDE7D5]/50 dark:hover:bg-[#24342B]"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main Split Container */}
      <div className="max-w-6xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Editorial Garden Showcase */}
        <div className="lg:col-span-6 relative rounded-3xl overflow-hidden min-h-[340px] lg:min-h-[min(580px,calc(100vh-220px))] border border-[#304B3B]/10 dark:border-[#DDE7D5]/10 shadow-xl">
          {/* Absolute so the photo never sets the card height: it crops (object-cover) instead of
              growing with the screen width and pushing the card past the viewport. */}
          <RecipeImage
            src="/src/assets/images/hero_garden_kitchen_1796958127204.jpg"
            alt={lang === 'id' ? 'Hidangan Dapur Kebun Descip' : 'Descip Garden Kitchen Spread'}
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#16221B]/90 via-[#16221B]/35 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 p-7 sm:p-9 text-[#FAF8F2] space-y-3">
            <p className="text-xs font-medium tracking-wide text-[#E7B78A]">{t.home.heroEyebrow}</p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold leading-tight">
              {t.auth.welcomeTitle}
            </h1>
            <p className="text-sm text-[#FAF8F2]/85 max-w-md leading-relaxed">
              {t.auth.welcomeSub}
            </p>
          </div>
        </div>

        {/* Right Authentication & Demo Role Access */}
        <div className="lg:col-span-6 flex flex-col justify-center gap-6">
          {notice ? (
            renderNotice(notice)
          ) : blockedUser ? (
            renderBlockedState(blockedUser)
          ) : (
            <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#18231C] border border-[#304B3B]/12 dark:border-[#DDE7D5]/12 shadow-xl space-y-6">
              {/* Mode Switcher Tabs */}
              <div className="flex items-center gap-1 p-1 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/10 dark:border-[#DDE7D5]/10">
                {(['login', 'register', 'forgot'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => {
                      setMode(tab);
                      setForgotSent(false);
                    }}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                      mode === tab
                        ? 'bg-[#304B3B] text-[#FAF8F2] dark:bg-[#73967B] dark:text-[#111914]'
                        : 'text-[#586B5E] dark:text-[#A1B3A6] hover:text-[#304B3B]'
                    }`}
                  >
                    {tab === 'login' ? t.auth.login : tab === 'register' ? t.auth.register : t.auth.forgot}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] mb-1.5">
                        {t.auth.fullName}
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 absolute left-3.5 top-3.5 text-[#586B5E]" />
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Dewi Anggraini"
                          className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#73967B]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] mb-1.5">
                        {t.auth.location}
                      </label>
                      <div className="relative">
                        <MapPin className="w-4 h-4 absolute left-3.5 top-3.5 text-[#586B5E]" />
                        <input
                          type="text"
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          placeholder="Bandung"
                          className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#73967B]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] mb-1.5">
                    {t.auth.email}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3.5 top-3.5 text-[#586B5E]" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@email.com"
                      className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#73967B]"
                    />
                  </div>
                </div>

                {codeStep && (
                  <div>
                    <label className="block text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] mb-1.5">
                      {lang === 'id' ? 'Kode dari Email' : 'Code from Email'}
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 absolute left-3.5 top-3.5 text-[#586B5E]" />
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 10))}
                        placeholder="123456"
                        className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#73967B]"
                      />
                    </div>
                  </div>
                )}

                {(mode !== 'forgot' || codeStep) && (
                  <div>
                    <label className="block text-xs font-semibold text-[#304B3B] dark:text-[#DDE7D5] mb-1.5">
                      {codeStep ? (lang === 'id' ? 'Kata Sandi Baru' : 'New Password') : t.auth.password}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 absolute left-3.5 top-3.5 text-[#586B5E]" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete={codeStep ? 'new-password' : undefined}
                        placeholder="••••••••"
                        className="w-full pl-10 pr-11 py-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] border border-[#304B3B]/15 dark:border-[#DDE7D5]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#73967B]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label={showPassword ? (lang === 'id' ? 'Sembunyikan sandi' : 'Hide password') : (lang === 'id' ? 'Lihat sandi' : 'Show password')}
                        className="absolute right-3 top-2.5 p-1 text-[#586B5E] hover:text-[#304B3B] dark:text-[#A1B3A6]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {mode === 'forgot' && forgotSent && (
                  <div className="p-3.5 rounded-2xl bg-[#DDE7D5]/60 dark:bg-[#24342B] text-xs font-medium text-[#304B3B] dark:text-[#DDE7D5]">
                    {t.auth.resetSent}
                  </div>
                )}

                <LiquidButton type="submit" variant="primary" size="lg" className="w-full" disabled={busy}>
                  <KeyRound className="w-4 h-4" />
                  {mode === 'login' ? t.auth.login : mode === 'register' ? t.auth.register : t.auth.forgot}
                </LiquidButton>
              </form>

              {/* Quick Demo Account Switcher (Dev Preview Only) */}
              {LOCAL_DEMO && import.meta.env.DEV && (
                <div className="pt-4 border-t border-[#304B3B]/10 dark:border-[#DDE7D5]/10 space-y-3">
                  <p className="text-xs font-semibold text-[#586B5E] dark:text-[#A1B3A6]">{t.auth.demoAccounts}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {users.slice(0, 6).map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => onQuickDemoLogin(u)}
                        className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-[#FAF8F2] dark:bg-[#111914] hover:bg-[#DDE7D5]/60 dark:hover:bg-[#24342B] border border-[#304B3B]/10 dark:border-[#DDE7D5]/10 text-left transition-colors"
                      >
                        <UserAvatarBadge avatarId={u.avatarId} avatarUrl={u.avatarUrl} name={u.name} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-[#1E2E24] dark:text-[#EDF2EC] truncate">{u.name}</p>
                          <p className="text-[11px] text-[#586B5E] dark:text-[#A1B3A6] truncate">
                            {u.role === 'owner' ? (lang === 'id' ? 'Pemilik' : 'Owner') : (lang === 'id' ? 'Anggota' : 'Member')} · {u.status}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <p className="text-center text-xs text-[#586B5E] dark:text-[#A1B3A6]">
        Descip · Private Edition
      </p>
    </div>
  );
};
