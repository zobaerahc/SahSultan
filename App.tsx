import { useCallback, useEffect, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import {
  getDayKeyFromDate,
  getTodayIso,
  type Category,
  type DayKey,
  type Doctor,
  type SiteSettings,
} from './types';
import { api } from './utils/api';
import {
  AppointmentsPage,
  CategoriesPage,
  DoctorsPage,
  HomePage,
  type PublicTab,
} from './components/PublicPages';
import { ClinicLogo } from './components/ClinicPadHeader';
import { DoctorProfileModal } from './components/DoctorProfileModal';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AdminPanel } from './components/AdminPanel';

const NAV_LINKS: Array<{ id: PublicTab; label: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'doctors', label: 'Doctors' },
  { id: 'appointments', label: 'Appointments' },
  { id: 'categories', label: 'Categories' },
];

export default function App() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [today, setToday] = useState(getTodayIso());
  const [todayDayKey, setTodayDayKey] = useState<DayKey>(getDayKeyFromDate());

  const [activeTab, setActiveTab] = useState<PublicTab>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedDoctor, setSelectedDoctor] = useState<Doctor | null>(null);

  // Admin session stored strictly in React memory (never browser storage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState('1');
  const [isDefaultPassword, setIsDefaultPassword] = useState(false);
  const [mode, setMode] = useState<'public' | 'admin'>('public');
  const [loginModalOpen, setLoginModalOpen] = useState(false);

  const fetchBootstrap = useCallback(async () => {
    try {
      setLoadError('');
      const data = await api.bootstrap();
      setSettings(data.settings);
      setCategories(data.categories);
      setDoctors(data.doctors);
      setToday(data.today || getTodayIso());
      setTodayDayKey(data.todayDayKey || getDayKeyFromDate());
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'সার্ভার থেকে তথ্য লোড করা যায়নি।'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBootstrap();
  }, [fetchBootstrap]);

  useEffect(() => {
    if (settings?.site_name_en) {
      document.title = settings.site_name_en;
    }
  }, [settings?.site_name_en]);

  const handleNavigate = (tab: PublicTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const lastCopyrightTapRef = useRef(0);

  const handleOpenAdmin = () => {
    setMobileMenuOpen(false);
    if (adminToken) {
      setMode('admin');
      window.scrollTo({ top: 0 });
    } else {
      setLoginModalOpen(true);
    }
  };

  const handleCopyrightTouchEnd = () => {
    const now = Date.now();
    if (now - lastCopyrightTapRef.current < 380) {
      lastCopyrightTapRef.current = 0;
      handleOpenAdmin();
    } else {
      lastCopyrightTapRef.current = now;
    }
  };

  const handleLoginSuccess = (
    token: string,
    username: string,
    defaultPw: boolean
  ) => {
    setAdminToken(token);
    setAdminUsername(username);
    setIsDefaultPassword(defaultPw);
    setLoginModalOpen(false);
    setMode('admin');
    window.scrollTo({ top: 0 });
  };

  const handleLogout = async () => {
    if (adminToken) {
      await api.logout(adminToken).catch(() => {});
    }
    setAdminToken(null);
    setMode('public');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-5xl space-y-6 animate-pulse">
          <div className="h-14 bg-[#E4EAF5] rounded-md" />
          <div className="h-32 bg-[#E4EAF5] rounded-md" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="h-52 bg-[#E4EAF5] rounded-xl" />
            <div className="h-52 bg-[#E4EAF5] rounded-xl" />
            <div className="h-52 bg-[#E4EAF5] rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !settings) {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#DCE2EE] rounded-xl p-6 text-center space-y-4">
          <h1 className="text-lg font-bold text-[#111B33] font-display">
            সংযোগ স্থাপন করা যায়নি
          </h1>
          <p className="text-sm text-[#4A5875]">{loadError || 'তথ্য লোড করতে সমস্যা হয়েছে।'}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              fetchBootstrap();
            }}
            className="px-4 py-2 rounded-md bg-[#1B3589] text-white text-sm font-semibold hover:bg-[#122461] cursor-pointer"
          >
            আবার চেষ্টা করুন
          </button>
        </div>
      </div>
    );
  }

  if (mode === 'admin' && adminToken) {
    return (
      <AdminPanel
        token={adminToken}
        adminUsername={adminUsername}
        isDefaultPassword={isDefaultPassword}
        settings={settings}
        categories={categories}
        doctors={doctors}
        today={today}
        todayDayKey={todayDayKey}
        onExitToSite={() => setMode('public')}
        onLogout={handleLogout}
        onRefreshBootstrap={fetchBootstrap}
        onSettingsUpdated={setSettings}
        onPasswordChanged={(newUser) => {
          setAdminUsername(newUser);
          setIsDefaultPassword(false);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FB] text-[#111B33]">
      {/* Top Bar: 1 row, 3 zones (Logo + Brand — 4 nav links — 1 primary CTA) */}
      <header className="no-print sticky top-0 z-40 bg-white/95 backdrop-blur-xs border-b border-[#DCE2EE]">
        <div className="h-1 w-full bg-gradient-to-r from-[#1B3589] via-[#0B7A41] to-[#D4A62A]" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Logo + Single-line brand title */}
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className="inline-flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-[#1B3589] font-display whitespace-nowrap shrink-0 cursor-pointer hover:text-[#122461] transition-colors min-w-0 max-w-[250px] sm:max-w-none"
          >
            <ClinicLogo
              logoUrl={settings.logo_url}
              alt={settings.site_name_en}
              size="sm"
            />
            <span className="truncate">{settings.nav_brand || settings.site_name_bn}</span>
          </button>

          {/* Zone 2: Exact 4 single-line text nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_LINKS.map((link) => {
              const active = activeTab === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => handleNavigate(link.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-[#1B3589] font-semibold'
                      : 'text-[#4A5875] hover:text-[#1B3589]'
                  }`}
                >
                  {link.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 right-0 -bottom-[19px] h-[2.5px] bg-[#0B7A41]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Mobile menu button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="নেভিগেশন মেন্যু"
            className="md:hidden w-10 h-10 rounded-md flex items-center justify-center text-[#111B33] hover:bg-[#EEF2FA] cursor-pointer shrink-0"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#DCE2EE] bg-white px-4 py-3 space-y-1">
            {NAV_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => handleNavigate(link.id)}
                className={`block w-full text-left px-3 py-2.5 rounded-md text-sm font-medium cursor-pointer ${
                  activeTab === link.id
                    ? 'bg-[#EEF2FA] text-[#1B3589] font-semibold'
                    : 'text-[#314061] hover:bg-[#F5F7FB]'
                }`}
              >
                {link.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Main Page View */}
      <main className="flex-1">
        {activeTab === 'home' && (
          <HomePage
            settings={settings}
            categories={categories}
            doctors={doctors}
            today={today}
            todayDayKey={todayDayKey}
            onSelectDoctor={setSelectedDoctor}
            onNavigate={handleNavigate}
          />
        )}
        {activeTab === 'doctors' && (
          <DoctorsPage
            categories={categories}
            doctors={doctors}
            todayDayKey={todayDayKey}
            onSelectDoctor={setSelectedDoctor}
          />
        )}
        {activeTab === 'appointments' && (
          <AppointmentsPage
            settings={settings}
            categories={categories}
            doctors={doctors}
            todayDayKey={todayDayKey}
          />
        )}
        {activeTab === 'categories' && (
          <CategoriesPage
            categories={categories}
            doctors={doctors}
            todayDayKey={todayDayKey}
            onSelectDoctor={setSelectedDoctor}
          />
        )}
      </main>

      {/* Dynamic Footer — Harmonized Royal Navy with Gold Accent Rule */}
      <footer className="no-print bg-[#0F1D47] text-[#E3E9F5] border-t-2 border-[#D4A62A]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 flex items-start gap-4">
            <ClinicLogo
              logoUrl={settings.logo_url}
              alt={settings.site_name_en}
              size="lg"
              className="mt-0.5 ring-2 ring-[#E5C96E]/80"
            />
            <div className="space-y-1.5 min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-white font-display leading-snug">
                {settings.site_name_bn}
              </h2>
              <p className="text-xs font-medium text-[#FDE68A]">{settings.site_name_en}</p>
              <p className="text-sm text-[#C7D2E8] leading-relaxed pt-1 max-w-md">
                {settings.footer_text}
              </p>
              {settings.reg_codes && (
                <p className="text-xs font-mono text-[#9EADD0] pt-1">
                  Reg. Code: {settings.reg_codes}
                </p>
              )}
            </div>
          </div>

          <div className="md:col-span-3 space-y-2.5">
            <h3 className="text-xs font-semibold text-[#FDE68A]">দ্রুত লিংক</h3>
            <ul className="space-y-1.5 text-sm text-[#C7D2E8]">
              {NAV_LINKS.map((link) => (
                <li key={link.id}>
                  <button
                    type="button"
                    onClick={() => handleNavigate(link.id)}
                    className="hover:text-white transition-colors cursor-pointer"
                  >
                    {link.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="md:col-span-4 space-y-2 text-sm text-[#C7D2E8]">
            <h3 className="text-xs font-semibold text-[#FDE68A]">যোগাযোগ</h3>
            <p>{settings.address}</p>
            <p className="font-mono tabular-nums">
              Serial: <span className="text-white font-semibold">{settings.serial_phone}</span>
            </p>
            <p className="font-mono tabular-nums">Manager: {settings.manager_phone}</p>
            {settings.email && <p className="text-xs text-[#A5B4D4]">{settings.email}</p>}
            <p className="text-xs text-[#A5B4D4] pt-1">{settings.opening_hours}</p>
          </div>
        </div>
        <div className="border-t border-[#1E3168]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#9EADD0]">
            <span
              onDoubleClick={handleOpenAdmin}
              onTouchEnd={handleCopyrightTouchEnd}
              className="select-none cursor-default touch-manipulation"
            >
              {settings.footer_copyright || `© ২০২৬ ${settings.site_name_bn}`}
            </span>
            <span>{settings.address}</span>
          </div>
        </div>
      </footer>

      {/* Doctor Profile & Serial Booking Modal */}
      <DoctorProfileModal
        doctor={selectedDoctor}
        settings={settings}
        onClose={() => setSelectedDoctor(null)}
      />

      {/* Admin Login Modal */}
      <AdminLoginModal
        open={loginModalOpen}
        clinicName={settings.site_name_bn}
        logoUrl={settings.logo_url}
        onClose={() => setLoginModalOpen(false)}
        onSuccess={handleLoginSuccess}
      />
    </div>
  );
}
