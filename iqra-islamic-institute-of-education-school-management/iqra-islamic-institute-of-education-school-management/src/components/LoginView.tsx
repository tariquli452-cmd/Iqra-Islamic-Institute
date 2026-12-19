import { useState, type FormEvent } from 'react';
import { Lock, LogIn, School, ShieldCheck, UserCheck, UserPlus, Users } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import { t } from '../i18n';
import PWAInstallButton from './PWAInstallButton';
import type { AuthUser, Language, SchoolSettings, UserRole } from '../types';

interface LoginViewProps {
  settings: SchoolSettings;
  adminConfigured: boolean;
  usesEnvPasscode: boolean;
  defaultAdminUsername: string;
  lang: Language;
  onToggleLang: () => void;
  onAuthenticated: (user: AuthUser) => void;
  onOpenOnlineAdmission?: () => void;
}

export default function LoginView({
  settings,
  adminConfigured,
  usesEnvPasscode,
  defaultAdminUsername,
  lang,
  onToggleLang,
  onAuthenticated,
  onOpenOnlineAdmission,
}: LoginViewProps) {
  const [role, setRole] = useState<UserRole>('admin');
  const [identifier, setIdentifier] = useState(defaultAdminUsername || 'admin');
  const [adminEmail, setAdminEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('Headmaster / Admin');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [setupDone, setSetupDone] = useState(adminConfigured);

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    setError('');
    setPassword('');
    if (nextRole === 'admin') {
      setIdentifier(defaultAdminUsername || 'admin');
    } else {
      setIdentifier('');
    }
  };

  const handleBootstrapAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError(t(lang, 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 'Password must be at least 6 characters.'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t(lang, 'পাসওয়ার্ড দুটি মিলছে না।', 'Passwords do not match.'));
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: JSON.stringify({
          username: identifier.trim() || 'admin',
          email: adminEmail.trim(),
          displayName: displayName.trim() || 'School Administrator',
          password,
        }),
      });
      setAuthToken(data.token);
      setSetupDone(true);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!identifier.trim() || !password) {
      setError(t(lang, 'আইডি এবং পাসওয়ার্ড দিন।', 'Please enter your ID and password.'));
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ role, identifier: identifier.trim(), password }),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const showFirstRunSetup = role === 'admin' && !setupDone && !usesEnvPasscode;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex items-center justify-center p-4 sm:p-8 lg:p-12">
      <main className="w-full max-w-[1220px] min-h-[660px] grid grid-cols-1 lg:grid-cols-[1.12fr_0.88fr] rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-xl shadow-slate-900/5">
        {/* Left Institutional Showcase Column */}
        <section className="p-8 sm:p-12 lg:p-14 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-200 bg-white">
          <div>
            <div className="flex items-center justify-between gap-4 mb-10">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl border border-slate-200 bg-slate-50 p-1 shrink-0 flex items-center justify-center overflow-hidden">
                  {settings.logo_url ? (
                    <img
                      src={settings.logo_url}
                      alt={settings.school_name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <School className="w-5 h-5 text-[#0D3440]" />
                  )}
                </div>
                <span className="text-xs font-semibold text-[#0D3440] truncate">
                  {t(lang, `শিক্ষাবর্ষ ${settings.academic_session}`, `Academic Session · ${settings.academic_session}`)}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <PWAInstallButton
                  lang={lang}
                  schoolName={settings.school_name}
                  logoUrl={settings.logo_url}
                />
                <button
                  type="button"
                  onClick={onToggleLang}
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:border-slate-400 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
                >
                  {lang === 'bn' ? 'English' : 'বাংলা'}
                </button>
              </div>
            </div>

            <div className="w-12 h-0.5 bg-[#0D3440] mb-7" />

            <h1 className="font-['Cormorant_Garamond',Hind_Siliguri,Georgia,serif] font-bold text-4xl sm:text-5xl xl:text-[3.5rem] leading-[1.08] tracking-tight text-slate-950 [text-wrap:balance]">
              {settings.school_name}
            </h1>
          </div>

          <div className="mt-10 pt-8 border-t border-slate-200 space-y-4">
            <p className="text-sm sm:text-base leading-relaxed text-slate-600 max-w-lg">
              {t(
                lang,
                'ভর্তি ফর্ম, হাজিরা, নোটিশ বোর্ড, টিচার নিয়োগ, ফি পেমেন্ট রিসিপ্ট, হল টিকিট স্ক্যানার, এ৪ মার্কশিট, সার্টিফিকেট এবং কিউআর আইডি কার্ড — সম্পূর্ণ একাডেমিক ব্যবস্থাপনা একত্রে।',
                'Complete school administration: admissions, daily attendance, notice board, fee receipts, QR hall tickets, A4 marksheets, certificates, and student ID cards.'
              )}
            </p>
            <div className="text-xs font-medium text-[#0D3440] tabular-nums">
              {settings.phone} · {settings.email}
            </div>
          </div>
        </section>

        {/* Right Auth Column */}
        <section className="p-8 sm:p-12 lg:p-14 bg-slate-50/70 flex flex-col justify-between">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-950 mb-1.5">
              {showFirstRunSetup
                ? t(lang, 'প্রথমবার এডমিন সেটআপ', 'Admin Initialization')
                : t(lang, 'পোর্টাল লগইন', 'Portal Sign In')}
            </h2>
            <p className="text-sm text-slate-600 mb-7">
              {showFirstRunSetup
                ? t(
                    lang,
                    'সফটওয়্যার শুরু করতে এডমিন ইউজারনেম ও পাসওয়ার্ড তৈরি করুন।',
                    'Create your administrator credentials to initialize the portal.'
                  )
                : t(lang, 'আপনার ভূমিকা নির্বাচন করে প্রবেশ করুন।', 'Select your role and enter your credentials.')}
            </p>

            {/* Segmented Role Tabs */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-xl mb-8">
              <button
                type="button"
                onClick={() => handleRoleChange('admin')}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  role === 'admin'
                    ? 'bg-[#0D3440] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{t(lang, 'এডমিন', 'Admin')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleRoleChange('teacher')}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  role === 'teacher'
                    ? 'bg-[#0D3440] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{t(lang, 'টিচার', 'Teacher')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleRoleChange('student')}
                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  role === 'student'
                    ? 'bg-[#0D3440] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>{t(lang, 'স্টুডেন্ট', 'Student')}</span>
              </button>
            </div>

            {error && (
              <div className="mb-5 px-4 py-3 rounded-xl border border-red-200 bg-red-50 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            {showFirstRunSetup ? (
              <form onSubmit={handleBootstrapAdmin} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t(lang, 'এডমিন ইউজারনেম', 'Admin Username')}
                    </label>
                    <input
                      type="text"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      required
                      placeholder="admin"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white text-slate-950 focus:outline-none focus:border-[#0D3440]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t(lang, 'এডমিন ইমেইল (যেকোনো মেল)', 'Admin Email (Any Mail)')}
                    </label>
                    <input
                      type="email"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@gmail.com"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white text-slate-950 focus:outline-none focus:border-[#0D3440]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t(lang, 'এডমিনের পূর্ণ নাম', 'Display Name')}
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white text-slate-950 focus:outline-none focus:border-[#0D3440]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t(lang, 'নতুন পাসওয়ার্ড (৬+ অক্ষর)', 'New Password (6+ chars)')}
                    </label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={6}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white text-slate-950 focus:outline-none focus:border-[#0D3440]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t(lang, 'নিশ্চিত করুন', 'Confirm Password')}
                    </label>
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={6}
                      placeholder="••••••••"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white text-slate-950 focus:outline-none focus:border-[#0D3440]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 bg-[#0D3440] hover:bg-[#092630] text-white py-3.5 px-6 rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                  <span>
                    {loading
                      ? t(lang, 'সেভ হচ্ছে...', 'Initializing...')
                      : t(lang, 'এডমিন সেটআপ সম্পন্ন করুন', 'Complete Setup')}
                  </span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {role === 'admin'
                      ? t(lang, 'এডমিন ইউজারনেম বা ইমেইল', 'Admin Username or Email')
                      : role === 'teacher'
                      ? t(lang, 'টিচার ইমেইল আইডি অথবা টিচার কোড', 'Teacher Email ID or Code')
                      : t(lang, 'স্টুডেন্ট ইমেইল আইডি অথবা স্টুডেন্ট কোড', 'Student Email ID or Code')}
                  </label>
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    required
                    placeholder={
                      role === 'admin'
                        ? t(lang, 'admin বা yourmail@gmail.com', 'admin or yourmail@gmail.com')
                        : role === 'teacher'
                        ? t(lang, 'teacher@school.com বা TCH-2026-001', 'teacher@school.com or TCH-2026-001')
                        : t(lang, 'student@school.com বা VN-2026-001', 'student@school.com or VN-2026-001')
                    }
                    className="w-full px-4 py-3 text-sm rounded-xl border border-slate-300 bg-white text-slate-950 focus:outline-none focus:border-[#0D3440] transition-colors"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t(lang, 'পাসওয়ার্ড', 'Password')}
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                    className="w-full px-4 py-3 text-sm rounded-xl border border-slate-300 bg-white text-slate-950 focus:outline-none focus:border-[#0D3440] transition-colors"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-[#0D3440] hover:bg-[#092630] text-white py-3.5 px-6 rounded-xl text-sm font-semibold disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                >
                  <LogIn className="w-4 h-4" />
                  <span>
                    {loading
                      ? t(lang, 'প্রবেশ করা হচ্ছে...', 'Signing in...')
                      : t(lang, 'পোর্টালে প্রবেশ করুন', 'Sign In')}
                  </span>
                </button>
              </form>
            )}

            {onOpenOnlineAdmission && (
              <div className="mt-6 pt-5 border-t border-slate-200/80">
                <button
                  type="button"
                  onClick={onOpenOnlineAdmission}
                  className="w-full py-3 px-4 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>
                    {t(
                      lang,
                      'নতুন শিক্ষার্থী? অনলাইন ভর্তি আবেদন করুন',
                      'New Student? Apply for Online Admission'
                    )}
                  </span>
                </button>
              </div>
            )}
          </div>

          <footer className="mt-8 pt-5 border-t border-slate-200 text-xs leading-relaxed text-slate-500 space-y-1">
            <p className="font-medium text-slate-700">{settings.address}</p>
            <p>
              {role === 'admin' &&
                t(
                  lang,
                  'কন্ট্রোলার অ্যাক্সেস — যেকোনো ডেস্কটপ থেকে ইমেইল ও পাসওয়ার্ড দিয়ে সম্পূর্ণ নিয়ন্ত্রণ',
                  'Controller access — full system management from any desktop via email & password'
                )}
              {role === 'teacher' &&
                t(
                  lang,
                  'টিচার অ্যাক্সেস — মার্কস এন্ট্রি, রুটিন দেখা, রেজাল্ট, হল টিকিট স্ক্যানার ও নতুন ভর্তি',
                  'Teacher access — marks entry, routine, results, QR scanner & new admissions'
                )}
              {role === 'student' &&
                t(
                  lang,
                  'স্টুডেন্ট অ্যাক্সেস — রুটিন, বেতন বকেয়া, রেজাল্ট ও অ্যাডমিট (বকেয়া থাকলে রেজাল্ট/অ্যাডমিট বন্ধ)',
                  'Student access — routine, fee dues, marksheet & admit card (locked if fees due)'
                )}
            </p>
          </footer>
        </section>
      </main>
    </div>
  );
}
