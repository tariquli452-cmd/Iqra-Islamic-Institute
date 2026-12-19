import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ClipboardCheck,
  FileSpreadsheet,
  GraduationCap,
  IdCard,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  QrCode,
  Receipt,
  School,
  Settings,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import AdmissionModule from './components/AdmissionModule';
import AdmitCardModule from './components/AdmitCardModule';
import AttendanceModule from './components/AttendanceModule';
import CertificateModule from './components/CertificateModule';
import DashboardOverview from './components/DashboardOverview';
import FeeModule from './components/FeeModule';
import GoogleSheetsModule from './components/GoogleSheetsModule';
import IdCardModule from './components/IdCardModule';
import LoginView from './components/LoginView';
import MarksEntryModule from './components/MarksEntryModule';
import MarksheetModule from './components/MarksheetModule';
import NoticeModule from './components/NoticeModule';
import OfflineIndicator from './components/OfflineIndicator';
import OnlineAdmissionView from './components/OnlineAdmissionView';
import PWAInstallButton from './components/PWAInstallButton';
import QRScannerModule from './components/QRScannerModule';
import RoutineModule from './components/RoutineModule';
import SettingsModule from './components/SettingsModule';
import StudentListModule from './components/StudentListModule';
import SubjectManagerModule from './components/SubjectManagerModule';
import TeacherModule from './components/TeacherModule';
import { useKeepAlive } from './hooks/useKeepAlive';
import { NAV_LABELS, t } from './i18n';
import { ApiError, apiFetch, getAuthToken, setAuthToken } from './lib/api';
import type {
  AuthUser,
  Language,
  NavTab,
  SchoolSettings,
  Student,
  Subject,
  Teacher,
} from './types';

const DEFAULT_SETTINGS: SchoolSettings = {
  school_name: 'Iqra Islamic Institute of Education',
  address: 'Vill-Babupur, P.o-Budhia, P.s-English Bazar,Dist-Malda,732128',
  phone: '+91 8371827080',
  email: 'hossian.akmal@gmail.com',
  logo_url: '/school-logo.png',
  academic_session: '2026-2027',
  principal_name: 'Headmaster',
};

const NAV_ITEMS: Array<{ id: NavTab; icon: typeof LayoutDashboard; roles: Array<'admin' | 'teacher' | 'student'> }> = [
  { id: 'dashboard', icon: LayoutDashboard, roles: ['admin'] },
  { id: 'admission', icon: UserPlus, roles: ['admin', 'teacher'] },
  { id: 'students', icon: Users, roles: ['admin'] },
  { id: 'attendance', icon: CalendarCheck, roles: ['admin'] },
  { id: 'teachers', icon: UserCheck, roles: ['admin'] },
  { id: 'fees', icon: Receipt, roles: ['admin', 'student'] },
  { id: 'subjects', icon: BookOpen, roles: ['admin'] },
  { id: 'marks', icon: FileSpreadsheet, roles: ['admin', 'teacher'] },
  { id: 'marksheet', icon: GraduationCap, roles: ['admin', 'teacher', 'student'] },
  { id: 'admit', icon: ClipboardCheck, roles: ['admin', 'teacher', 'student'] },
  { id: 'qrscanner', icon: QrCode, roles: ['admin', 'teacher'] },
  { id: 'idcard', icon: IdCard, roles: ['admin'] },
  { id: 'certificates', icon: Award, roles: ['admin'] },
  { id: 'notices', icon: Megaphone, roles: ['admin'] },
  { id: 'routine', icon: CalendarDays, roles: ['admin', 'teacher', 'student'] },
  { id: 'settings', icon: Settings, roles: ['admin'] },
  { id: 'sheets', icon: FileSpreadsheet, roles: ['admin'] },
];

function getDefaultTabForRole(role: AuthUser['role']): NavTab {
  if (role === 'teacher') return 'marks';
  if (role === 'student') return 'routine';
  return 'dashboard';
}

export default function App() {
  const [lang, setLang] = useState<Language>('en');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [navHistory, setNavHistory] = useState<NavTab[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showOnlineAdmission, setShowOnlineAdmission] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('admission') === 'online';
    } catch {
      return false;
    }
  });

  const [settings, setSettings] = useState<SchoolSettings>(DEFAULT_SETTINGS);
  const [authStatus, setAuthStatus] = useState({
    loaded: false,
    adminConfigured: true,
    usesEnvPasscode: false,
    adminUsername: 'admin',
  });

  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);

  const [focusedStudentId, setFocusedStudentId] = useState<number | null>(null);
  const [previewAdmissionStudent, setPreviewAdmissionStudent] = useState<Student | null>(null);

  useEffect(() => {
    let active = true;
    let retryTimer: number | null = null;

    const bootstrapPortal = () => {
      const savedToken = getAuthToken();
      Promise.all([
        fetch('/api/public/school-info', { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        fetch('/api/auth/status', { cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
        savedToken
          ? apiFetch<{ user: AuthUser }>('/api/auth/me').catch((err) => {
              if (err instanceof ApiError && err.status === 401) {
                setAuthToken(null);
              }
              return null;
            })
          : Promise.resolve(null),
      ]).then(([info, status, me]) => {
        if (!active) return;
        if (info && info.school_name) {
          setSettings(info);
        }
        if (me && me.user) {
          setUser(me.user);
          setActiveTab(getDefaultTabForRole(me.user.role));
        }
        if (status) {
          setAuthStatus({
            loaded: true,
            adminConfigured: Boolean(status.adminConfigured),
            usesEnvPasscode: Boolean(status.usesEnvPasscode),
            adminUsername: status.adminUsername || 'admin',
          });
        } else {
          setAuthStatus((prev) => ({ ...prev, loaded: true }));
          retryTimer = window.setTimeout(bootstrapPortal, 3000);
        }
      });
    };

    bootstrapPortal();
    return () => {
      active = false;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, []);

  const refreshStudents = useCallback(async () => {
    const data = await apiFetch<Student[]>('/api/students');
    setStudents(data);
  }, []);

  const refreshTeachers = useCallback(async () => {
    if (!user || user.role === 'student') {
      setTeachers([]);
      return;
    }
    const data = await apiFetch<Teacher[]>('/api/teachers');
    setTeachers(data);
  }, [user]);

  const refreshSubjects = useCallback(async () => {
    const data = await apiFetch<Subject[]>('/api/subjects');
    setSubjects(data);
  }, []);

  const refreshAll = useCallback(async () => {
    if (!user) return;
    const [latestSettings] = await Promise.all([
      apiFetch<SchoolSettings>('/api/settings'),
      refreshStudents(),
      refreshSubjects(),
      user.role !== 'student' ? refreshTeachers() : Promise.resolve(),
    ]);
    if (latestSettings) setSettings(latestSettings);
  }, [user, refreshStudents, refreshSubjects, refreshTeachers]);

  useEffect(() => {
    if (user) {
      refreshAll().catch(() => {});
    }
  }, [user, refreshAll]);

  useKeepAlive(Boolean(user), () => {
    if (user) {
      refreshAll().catch(() => {});
    } else {
      const savedToken = getAuthToken();
      if (savedToken) {
        apiFetch<{ user: AuthUser }>('/api/auth/me')
          .then((me) => {
            if (me && me.user) {
              setUser(me.user);
              setActiveTab(getDefaultTabForRole(me.user.role));
            }
          })
          .catch((err) => {
            if (err instanceof ApiError && err.status === 401) {
              setAuthToken(null);
            }
          });
      }
      fetch('/api/public/school-info', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((info) => {
          if (info && info.school_name) setSettings(info);
        })
        .catch(() => {});
    }
  });

  useEffect(() => {
    if (settings.school_name) {
      document.title = `${settings.school_name} — School Management`;
      const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
      if (appleTitle) {
        appleTitle.setAttribute('content', settings.school_name.slice(0, 12));
      }
    }
    const iconHref = settings.logo_url || '/pwa-192x192.png';
    const iconLinks = document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]');
    iconLinks.forEach((el) => {
      el.setAttribute('href', iconHref);
    });
  }, [settings.school_name, settings.logo_url]);

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setActiveTab('dashboard');
    setStudents([]);
    setTeachers([]);
    setFocusedStudentId(null);
    setPreviewAdmissionStudent(null);
  };

  if (!authStatus.loaded) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Loading portal...
      </div>
    );
  }

  if (!user) {
    if (showOnlineAdmission) {
      return (
        <>
          <OnlineAdmissionView
            settings={settings}
            lang={lang}
            onToggleLang={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
            onBackToLogin={() => {
              setShowOnlineAdmission(false);
              try {
                const url = new URL(window.location.href);
                url.searchParams.delete('admission');
                window.history.replaceState({}, '', url.pathname + url.search + url.hash);
              } catch {
                // ignore history errors
              }
            }}
          />
          <OfflineIndicator lang={lang} />
        </>
      );
    }
    return (
      <>
        <LoginView
          settings={settings}
          adminConfigured={authStatus.adminConfigured}
          usesEnvPasscode={authStatus.usesEnvPasscode}
          defaultAdminUsername={authStatus.adminUsername}
          lang={lang}
          onToggleLang={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
          onOpenOnlineAdmission={() => setShowOnlineAdmission(true)}
          onAuthenticated={(loggedUser) => {
            setUser(loggedUser);
            setActiveTab(getDefaultTabForRole(loggedUser.role));
            setAuthStatus((prev) => ({ ...prev, adminConfigured: true }));
          }}
        />
        <OfflineIndicator lang={lang} />
      </>
    );
  }

  const allowedNavItems = NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const homeTab = getDefaultTabForRole(user.role);
  const currentTab: NavTab = allowedNavItems.some((item) => item.id === activeTab)
    ? activeTab
    : homeTab;
  const canGoBack = currentTab !== homeTab || navHistory.length > 0;

  const navigateTo = (nextTab: NavTab) => {
    if (nextTab === currentTab) return;
    if (nextTab !== 'admission') setPreviewAdmissionStudent(null);
    setNavHistory((prev) => [...prev.slice(-15), currentTab]);
    setActiveTab(nextTab);
  };

  const handleGoBack = () => {
    setNavHistory((prev) => {
      const validCopy = [...prev];
      while (validCopy.length > 0) {
        const candidate = validCopy.pop()!;
        if (candidate !== currentTab && allowedNavItems.some((item) => item.id === candidate)) {
          if (candidate !== 'admission') setPreviewAdmissionStudent(null);
          setActiveTab(candidate);
          return validCopy;
        }
      }
      if (homeTab !== 'admission') setPreviewAdmissionStudent(null);
      setActiveTab(homeTab);
      return [];
    });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex w-64 shrink-0 bg-white border-r border-slate-200 flex-col justify-between sticky top-0 h-screen">
        <div className="flex flex-col min-h-0 flex-1">
          <div className="px-4 py-4 border-b border-slate-200 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl border border-slate-200 bg-slate-50 p-1 shrink-0 flex items-center justify-center overflow-hidden">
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
            <div className="min-w-0">
              <p className="font-semibold text-sm text-slate-950 truncate leading-tight">
                {settings.school_name}
              </p>
              <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                {settings.academic_session}
              </p>
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto p-3 space-y-1">
            {allowedNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    navigateTo(item.id);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#0D3440] text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{NAV_LABELS[item.id][lang]}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t border-slate-200 space-y-2">
          <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <p className="text-xs font-semibold text-slate-900 truncate">{user.name}</p>
            <p className="text-[11px] text-slate-500 font-mono uppercase tracking-wide mt-0.5">
              {user.role} · {user.code}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-red-700 border border-red-200 bg-red-50/70 hover:bg-red-100/80 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t(lang, 'লগআউট', 'Logout')}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 w-72 bg-white h-full flex flex-col justify-between border-r border-slate-200">
            <div className="flex flex-col min-h-0 flex-1">
              <div className="px-4 py-4 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  {settings.logo_url && (
                    <img
                      src={settings.logo_url}
                      alt={settings.school_name}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-lg object-contain border border-slate-200 p-0.5 shrink-0"
                    />
                  )}
                  <span className="text-sm font-semibold text-slate-950 truncate">
                    {settings.school_name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                {allowedNavItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        navigateTo(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors ${
                        isActive
                          ? 'bg-[#0D3440] text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{NAV_LABELS[item.id][lang]}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <div className="p-3 border-t border-slate-200 shrink-0">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-red-700 border border-red-200 bg-red-50/70"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t(lang, 'লগআউট', 'Logout')}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="no-print bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <Menu className="w-4 h-4" />
            </button>
            {canGoBack && (
              <button
                type="button"
                onClick={handleGoBack}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-950 flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title={t(lang, 'পিছনে যান', 'Go Back')}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t(lang, 'ফিরে যান', 'Back')}</span>
              </button>
            )}
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="hidden sm:inline text-xs font-medium text-slate-500 whitespace-nowrap truncate max-w-[260px]">
                {settings.school_name}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="text-base sm:text-lg font-bold text-slate-950 truncate">
                {NAV_LABELS[currentTab][lang]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton
              lang={lang}
              schoolName={settings.school_name}
              logoUrl={settings.logo_url}
            />
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:border-slate-400 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'bn' ? 'English' : 'বাংলা'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-6 max-w-[1440px] w-full mx-auto min-w-0">
          {currentTab === 'dashboard' && user.role === 'admin' && (
            <DashboardOverview
              user={user}
              settings={settings}
              lang={lang}
              onNavigate={(tab) => navigateTo(tab)}
            />
          )}

          {currentTab === 'admission' && (user.role === 'admin' || user.role === 'teacher') && (
            <AdmissionModule
              settings={settings}
              students={students}
              role={user.role}
              lang={lang}
              initialPreviewStudent={previewAdmissionStudent}
              onRefreshStudents={refreshStudents}
            />
          )}

          {currentTab === 'students' && user.role === 'admin' && (
            <StudentListModule
              students={students}
              role={user.role}
              lang={lang}
              schoolName={settings.school_name}
              onRefreshStudents={refreshStudents}
              onOpenPrintForm={(stu) => {
                setPreviewAdmissionStudent(stu);
                navigateTo('admission');
              }}
              onOpenMarksheet={(stu) => {
                setFocusedStudentId(stu.id);
                navigateTo('marksheet');
              }}
              onOpenAdmitCard={(stu) => {
                setFocusedStudentId(stu.id);
                navigateTo('admit');
              }}
              onOpenIdCard={(stu) => {
                setFocusedStudentId(stu.id);
                navigateTo('idcard');
              }}
            />
          )}

          {currentTab === 'attendance' && user.role === 'admin' && (
            <AttendanceModule
              settings={settings}
              students={students}
              lang={lang}
            />
          )}

          {currentTab === 'teachers' && user.role === 'admin' && (
            <TeacherModule
              settings={settings}
              teachers={teachers}
              lang={lang}
              onRefreshTeachers={refreshTeachers}
            />
          )}

          {currentTab === 'fees' && (user.role === 'admin' || user.role === 'student') && (
            <FeeModule
              settings={settings}
              students={students}
              role={user.role}
              lang={lang}
              onRefreshStudents={refreshStudents}
              onOpenSettings={() => setActiveTab('settings')}
            />
          )}

          {currentTab === 'subjects' && user.role === 'admin' && (
            <SubjectManagerModule
              subjects={subjects}
              lang={lang}
              onRefreshSubjects={refreshSubjects}
            />
          )}

          {currentTab === 'marks' && (user.role === 'admin' || user.role === 'teacher') && (
            <MarksEntryModule
              students={students}
              subjects={subjects}
              lang={lang}
              onSaveAndViewMarksheet={(stu) => {
                setFocusedStudentId(stu.id);
                navigateTo('marksheet');
              }}
            />
          )}

          {currentTab === 'marksheet' && (
            <MarksheetModule
              settings={settings}
              students={students}
              subjects={subjects}
              role={user.role}
              lang={lang}
              initialStudentId={focusedStudentId}
            />
          )}

          {currentTab === 'admit' && (
            <AdmitCardModule
              settings={settings}
              students={students}
              subjects={subjects}
              role={user.role}
              lang={lang}
              initialStudentId={focusedStudentId}
            />
          )}

          {currentTab === 'qrscanner' && (user.role === 'admin' || user.role === 'teacher') && (
            <QRScannerModule
              settings={settings}
              students={students}
              role={user.role}
              lang={lang}
            />
          )}

          {currentTab === 'idcard' && user.role === 'admin' && (
            <IdCardModule
              settings={settings}
              students={students}
              role={user.role}
              lang={lang}
              initialStudentId={focusedStudentId}
            />
          )}

          {currentTab === 'certificates' && user.role === 'admin' && (
            <CertificateModule
              settings={settings}
              students={students}
              lang={lang}
            />
          )}

          {currentTab === 'notices' && user.role === 'admin' && (
            <NoticeModule
              settings={settings}
              lang={lang}
            />
          )}

          {currentTab === 'routine' && (
            <RoutineModule
              settings={settings}
              subjects={subjects}
              teachers={teachers}
              role={user.role}
              defaultClass={user.class_name || 'Class 2'}
              lang={lang}
            />
          )}

          {currentTab === 'settings' && user.role === 'admin' && (
            <SettingsModule
              settings={settings}
              teachers={teachers}
              lang={lang}
              onUpdateSettings={(updated) => setSettings(updated)}
              onRefreshAll={refreshAll}
              onRefreshTeachers={refreshTeachers}
            />
          )}

          {currentTab === 'sheets' && user.role === 'admin' && (
            <GoogleSheetsModule
              settings={settings}
              students={students}
              teachers={teachers}
              subjects={subjects}
              role={user.role}
              lang={lang}
              onRefreshStudents={refreshStudents}
            />
          )}
        </main>
      </div>
      <OfflineIndicator lang={lang} />
    </div>
  );
}
