import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { OrgLogo } from './OrgLogo';
import {
  Monitor,
  MapPin,
  Tv,
  FileImage,
  ShoppingBag,
  Menu,
  List,
  Shuffle,
  LayoutDashboard,
  LogOut,
  UserPlus,
  Users,
  Shield,
  Eye,
  Music,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  Activity,
  Clock,
  Calendar,
  DollarSign,
  Sun,
  Moon,
  Building2,
  X,
  Globe
} from 'lucide-react';

const THEME_OPTIONS = [
  { id: 'red', label: 'Roșu', ariaLabel: 'Tema Roșie', swatch: 'bg-rose-500', ring: 'ring-rose-500' },
  { id: 'blue', label: 'Albastru', ariaLabel: 'Tema Albastră', swatch: 'bg-blue-500', ring: 'ring-blue-500' },
  { id: 'green', label: 'Verde', ariaLabel: 'Tema Verde', swatch: 'bg-emerald-500', ring: 'ring-emerald-500' },
  { id: 'purple', label: 'Violet', ariaLabel: 'Tema Violet', swatch: 'bg-violet-600', ring: 'ring-violet-600' },
];

const menuItems = [
  { path: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { path: '/live-preview', icon: Eye, label: 'Live Preview' },
  { path: '/locations', icon: MapPin, label: 'Locații' },
  { path: '/screens', icon: Tv, label: 'Ecrane' },
  { path: '/content', icon: FileImage, label: 'Conținut' },
  { path: '/screen-sync', icon: Shuffle, label: 'Sincronizare' },
  { path: '/happy-hour', icon: ChevronRight, label: 'Happy Hour' },
  { path: '/playlists', icon: List, label: 'Playlist-uri' },
  { path: '/products', icon: ShoppingBag, label: 'Produse' },
  { path: '/digital-menus', icon: Menu, label: 'Meniuri Digitale' },
  { path: '/audio', icon: Music, label: 'Muzică & Reclame' },
  { path: '/brands', icon: List, label: 'Brandurile noastre' },
];

const adminMenuItems = [
  { path: '/organizations', icon: Building2, label: 'Clienți' },
  { path: '/users', icon: Users, label: 'Utilizatori' },
  { path: '/invitations', icon: UserPlus, label: 'Invitații' },
  { path: '/activity-logs', icon: Activity, label: 'Jurnale Activitate' },
  { path: '/billing', icon: DollarSign, label: 'Facturare' },
];

export const DashboardLayout = ({ children }) => {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    const saved = localStorage.getItem('sidebarCollapsed');
    return saved === 'true';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [orgMenuOpen, setOrgMenuOpen] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem('app-theme') || 'red');
  const [isDarkMode, setIsDarkMode] = useState(() => localStorage.getItem('app-dark-mode') === 'true');
  const [currentTime, setCurrentTime] = useState(new Date());
  const themeMenuRef = useRef(null);
  const orgMenuRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout, isAdmin, isSuperAdmin, selectedOrgId, selectOrganization, organizations, isTenantPortal, tenantOrgId } = useAuth();

  const activeThemeOption = THEME_OPTIONS.find((t) => t.id === theme) || THEME_OPTIONS[0];
  const activeOrgObj = organizations.find((o) => o.id === selectedOrgId);
  const tenantOrgObj = organizations.find((o) => o.id === tenantOrgId);
  const userOrgObj = organizations.find((o) => o.id === (user?.organization_id || 'default_sushimaster'));
  const sidebarOrgObj = isTenantPortal
    ? tenantOrgObj
    : isSuperAdmin()
      ? (selectedOrgId && selectedOrgId !== 'all' ? activeOrgObj : null)
      : userOrgObj;

  useEffect(() => {
    setMobileMenuOpen(false);
    setThemeMenuOpen(false);
    setOrgMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!themeMenuOpen && !orgMenuOpen) return;
    const handleClickOutside = (e) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target)) {
        setThemeMenuOpen(false);
      }
      if (orgMenuRef.current && !orgMenuRef.current.contains(e.target)) {
        setOrgMenuOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setThemeMenuOpen(false);
        setOrgMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [themeMenuOpen, orgMenuOpen]);

  useEffect(() => {
    const interval = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('app-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('app-dark-mode', isDarkMode);
  }, [isDarkMode]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const toggleSidebar = () => setIsSidebarCollapsed(!isSidebarCollapsed);

  // Generate initials for avatar
  const getInitials = (name) => {
    if (!name) return '?';
    return name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
  };

  const formatDate = (date) => {
    const days = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'];
    const months = ['Ian', 'Feb', 'Mar', 'Apr', 'Mai', 'Iun', 'Iul', 'Aug', 'Sep', 'Oct', 'Noi', 'Dec'];
    return `${days[date.getDay()]}, ${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
  };

  const formatTime = (date) => {
    return date.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  return (
    <div className="flex min-h-screen w-full overflow-x-clip">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`${isSidebarCollapsed ? 'lg:w-20' : 'lg:w-[17rem]'} w-[17rem] h-screen fixed left-0 top-0 z-50 flex flex-col transition-transform duration-300 ease-in-out border-r border-slate-200/80 dark:border-slate-700/80 bg-white/95 lg:bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-xl ${
          mobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
        }`}
        data-testid="sidebar"
      >
        <div className="px-3 border-b border-slate-200/80 dark:border-slate-700/80 bg-white/90 dark:bg-slate-900/90 relative flex items-center justify-between lg:justify-center h-[72px] shrink-0">
          <Link to="/dashboard" className="flex items-center justify-center overflow-hidden flex-1 min-w-0 px-2">
            {isSidebarCollapsed ? (
              <>
                <img
                  src="/favicon.png?v=2"
                  alt="GetApp Smart Displays"
                  className="w-10 h-10 object-contain dark:hidden"
                />
                <img
                  src="/favicon_dark.png?v=1"
                  alt="GetApp Smart Displays"
                  className="w-10 h-10 object-contain hidden dark:block"
                />
              </>
            ) : (
              <>
                <img
                  src="/logo_smart_display.png?v=2"
                  alt="GetApp Smart Displays"
                  className="h-9 sm:h-10 object-contain max-w-full dark:hidden"
                />
                <img
                  src="/logo_smart_display_dark.png?v=1"
                  alt="GetApp Smart Displays"
                  className="h-9 sm:h-10 object-contain max-w-full hidden dark:block"
                />
              </>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Închide meniu"
            className="lg:hidden min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={isSidebarCollapsed ? "Extinde meniu" : "Restrânge meniu"}
            className="hidden lg:flex absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-6 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-full items-center justify-center shadow-md text-slate-500 dark:text-slate-400 hover:bg-brand-600 hover:border-brand-600 hover:text-white transition-colors z-[60]"
          >
            {isSidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1 overflow-y-auto hide-scrollbar">
          {menuItems.filter(item => {
            if (user?.role === 'manager') {
              // Limited set for manager
              const managerPaths = ['/dashboard', '/live-preview', '/locations', '/screens'];
              return managerPaths.includes(item.path);
            }
            return true;
          }).map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`sidebar-link ${isActive ? 'sidebar-link-active' : ''} ${isSidebarCollapsed ? 'justify-center' : ''}`}
                data-testid={`nav-${item.path.substring(1)}`}
                title={isSidebarCollapsed ? item.label : ''}
              >
                <Icon className="w-5 h-5 shrink-0" />
                {!isSidebarCollapsed && <span className="animate-in fade-in slide-in-from-left-2 duration-300">{item.label}</span>}
              </Link>
            );
          })}

          {/* Admin Menu Items */}
          {isAdmin() && (
            <>
              <div className="pt-4 pb-2">
                <div className="flex items-center gap-2 px-3 text-xs font-semibold text-slate-400 uppercase">
                  <Shield className="w-3 h-3 text-slate-400" />
                  Admin
                </div>
              </div>
              {adminMenuItems
                .filter((item) => {
                  // Only Super Admin on central platform can manage Organizations/Clients and Billing
                  if (item.path === '/organizations' || item.path === '/billing') {
                    return isSuperAdmin() && !isTenantPortal;
                  }
                  return true;
                })
                .map((item) => {
                  const Icon = item.icon;
                  const isActive = location.pathname === item.path;
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      className={`sidebar-link ${isActive ? 'sidebar-link-active' : ''} ${isSidebarCollapsed ? 'justify-center' : ''}`}
                      data-testid={`nav-${item.path.substring(1)}`}
                      title={isSidebarCollapsed ? item.label : ''}
                    >
                      <Icon className="w-5 h-5 shrink-0" />
                      {!isSidebarCollapsed && <span className="animate-in fade-in slide-in-from-left-2 duration-300">{item.label}</span>}
                    </Link>
                  );
                })}
            </>
          )}
        </nav>

        <div className="p-3.5 border-t border-slate-200/80 dark:border-slate-700/80">
          {!isSidebarCollapsed && (
            <div className="rounded-2xl bg-white/70 dark:bg-slate-900/70 backdrop-blur-sm border border-slate-200/80 dark:border-slate-700/80 p-3.5 mb-2.5 animate-in fade-in duration-300 shadow-sm">
              <div className="flex items-center gap-2 mb-1">
                <p className="text-xs text-slate-400">Autentificat ca</p>
                {isSuperAdmin() && (
                  <span className="px-1.5 py-0.5 bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 text-[10px] font-medium rounded">
                    Admin
                  </span>
                )}
                {user?.role === 'manager' && (
                  <span className="px-1.5 py-0.5 bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-[10px] font-medium rounded">
                    Manager
                  </span>
                )}
              </div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">{user?.full_name}</p>
              <p className="text-xs text-slate-400 truncate">{user?.email}</p>
              <div className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 truncate flex items-center gap-1.5">
                {!(isSuperAdmin() && !isTenantPortal && (!selectedOrgId || selectedOrgId === 'all')) ? (
                  <OrgLogo
                    org={sidebarOrgObj}
                    name={
                      isTenantPortal
                        ? (tenantOrgObj?.name || 'Sushi Han')
                        : isSuperAdmin()
                          ? (activeOrgObj?.name || selectedOrgId)
                          : (user?.organization_name || user?.organization_id || 'Sushi Master')
                    }
                    size="xs"
                  />
                ) : (
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {isTenantPortal
                    ? (tenantOrgObj?.name || 'Sushi Han')
                    : isSuperAdmin()
                      ? (selectedOrgId && selectedOrgId !== 'all'
                          ? (activeOrgObj?.name || selectedOrgId)
                          : 'Toate Organizațiile')
                      : (user?.organization_name || user?.organization_id || 'Sushi Master')}
                </span>
              </div>
            </div>
          )}
          <button
            onClick={handleLogout}
            className={`w-full flex items-center rounded-full text-slate-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-600 transition-colors duration-200 ${isSidebarCollapsed ? 'justify-center p-3' : 'gap-2 px-4 py-2.5'}`}
            data-testid="logout-button"
            title={isSidebarCollapsed ? "Deconectare" : ""}
          >
            <LogOut className="w-5 h-5 shrink-0" />
            {!isSidebarCollapsed && <span className="animate-in fade-in duration-300">Deconectare</span>}
          </button>
          {isSuperAdmin() && (
            <div className="mt-2 flex justify-center">
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700/70 text-[10px] font-medium tabular-nums text-slate-400 dark:text-slate-500">
                v{process.env.REACT_APP_BUILD_DATE || 'DEV'}
              </span>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className={`${isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-[17rem]'} flex-1 min-w-0 min-h-screen transition-all duration-300 ease-in-out flex flex-col`}>
        {/* Top Header Bar */}
        <header className="sticky top-0 z-40 px-3 sm:px-6 lg:px-8 h-[68px] lg:h-[72px] flex items-center border-b border-slate-200/80 dark:border-slate-700/80 shrink-0 bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl">
          <div className="flex items-center justify-between gap-2 sm:gap-4 w-full min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Deschide meniu"
                className="lg:hidden min-w-[44px] min-h-[44px] -ml-1 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>

            {/* Organization Switcher */}
            {isTenantPortal && isSuperAdmin() ? (
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 rounded-full px-3 py-1.5 shadow-sm min-w-0">
                  <OrgLogo org={tenantOrgObj} name={tenantOrgObj?.name || 'Sushi Han'} size="sm" />
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 hidden sm:inline">Portal Client:</span>
                  <span className="text-xs sm:text-sm font-bold text-amber-700 dark:text-amber-300 truncate max-w-[130px] sm:max-w-none">
                    {tenantOrgObj?.name || 'Sushi Han'}
                  </span>
                  <span className="hidden sm:inline text-[10px] font-bold text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/60 px-2 py-0.5 rounded-full uppercase">
                    Dedicat
                  </span>
                  <a
                    href="https://smr.onl"
                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-semibold ml-1 border-l border-amber-300 dark:border-amber-700 pl-2 hidden md:inline"
                    title="Mergi la panoul central Super Admin cu toate organizațiile"
                  >
                    Panou Central
                  </a>
                </div>
              </div>
            ) : isSuperAdmin() ? (
              <div ref={orgMenuRef} className="relative flex items-center gap-2 min-w-0">
                <div className="flex items-center gap-1.5 bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 rounded-full px-3 py-1 shadow-sm min-w-0">
                  {activeOrgObj ? (
                    <OrgLogo org={activeOrgObj} size="sm" />
                  ) : (
                    <Globe className="w-4 h-4 text-indigo-500 shrink-0" />
                  )}
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 hidden sm:inline">Client:</span>
                  <button
                    type="button"
                    data-testid="org-dropdown-trigger"
                    aria-label="Selectează organizația"
                    aria-expanded={orgMenuOpen}
                    onClick={() => setOrgMenuOpen((o) => !o)}
                    className="flex items-center gap-1.5 py-0.5 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 focus:outline-none min-w-0"
                  >
                    <span className="truncate max-w-[130px] sm:max-w-[220px]">
                      {activeOrgObj ? `${activeOrgObj.name} (${activeOrgObj.screens_count || 0} ecrane)` : 'Toate Organizațiile'}
                    </span>
                    <ChevronDown className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform duration-150 ${orgMenuOpen ? 'rotate-180' : ''}`} />
                  </button>
                  <Link
                    to="/organizations"
                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-semibold ml-1 hidden md:inline border-l border-slate-200 dark:border-slate-700 pl-2 shrink-0"
                    title="Gestionează organizațiile"
                  >
                    Setări
                  </Link>
                </div>

                {orgMenuOpen && (
                  <div
                    role="menu"
                    aria-label="Selectează client"
                    className="absolute left-0 top-full mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-2xl p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-[60] max-h-72 overflow-y-auto"
                  >
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={!selectedOrgId || selectedOrgId === 'all'}
                      onClick={() => {
                        setOrgMenuOpen(false);
                        selectOrganization('all');
                        window.location.reload();
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${!selectedOrgId || selectedOrgId === 'all'
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Globe className="w-4 h-4 text-indigo-500 shrink-0" />
                        <span className="truncate">Toate Organizațiile</span>
                      </span>
                      {(!selectedOrgId || selectedOrgId === 'all') && <Check className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />}
                    </button>

                    {organizations.map((org) => {
                      const isSel = selectedOrgId === org.id;
                      return (
                        <button
                          key={org.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSel}
                          onClick={() => {
                            setOrgMenuOpen(false);
                            selectOrganization(org.id);
                            window.location.reload();
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors mt-0.5 ${isSel
                            ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                            }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <OrgLogo org={org} size="sm" />
                            <span className="truncate">{org.name}</span>
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                              {org.screens_count || 0} ecrane
                            </span>
                            {isSel && <Check className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 rounded-full px-3 py-1.5 shadow-sm min-w-0">
                <OrgLogo org={userOrgObj} name={userOrgObj?.name || user?.organization_name || 'Sushi Master'} size="sm" />
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 hidden sm:inline">Organizație:</span>
                <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 truncate max-w-[140px] sm:max-w-none">
                  {user?.organization_name || 'Sushi Master'}
                </span>
              </div>
            )}
            </div>

            <div className="flex items-center gap-2 sm:gap-4 shrink-0">
              {/* Date & Time */}
              <div className="hidden md:flex items-center gap-3 text-right">
              <div>
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Calendar className="w-3 h-3" />
                  <span>{formatDate(currentTime)}</span>
                </div>
                <div className="flex items-center gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-300 justify-end">
                  <Clock className="w-3.5 h-3.5 text-brand-400" />
                  <span className="tabular-nums">{formatTime(currentTime)}</span>
                </div>
              </div>
            </div>

            {/* Theme Controls (Dropdown color picker + Dark Mode toggle) */}
            <div ref={themeMenuRef} className="relative flex items-center gap-1 px-1.5 py-1 bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 rounded-full shadow-sm">
              <button
                type="button"
                data-testid="theme-dropdown-trigger"
                aria-label={`Alege culoare temă (${activeThemeOption.label})`}
                aria-expanded={themeMenuOpen}
                onClick={() => setThemeMenuOpen((o) => !o)}
                title={`Tema: ${activeThemeOption.label}`}
                className="flex items-center gap-1.5 pl-1 pr-1.5 py-1 rounded-full hover:bg-white/80 dark:hover:bg-slate-700/80 transition-colors"
              >
                <span className={`w-4 h-4 rounded-full ${activeThemeOption.swatch} ring-2 ring-offset-1 ${activeThemeOption.ring} dark:ring-offset-slate-800 shadow-sm shrink-0`} />
                <ChevronDown className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 transition-transform duration-150 ${themeMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {themeMenuOpen && (
                <div
                  role="menu"
                  aria-label="Culori temă"
                  className="absolute right-0 top-full mt-2 w-40 rounded-2xl p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-[60]"
                >
                  {THEME_OPTIONS.map((opt) => {
                    const isActive = opt.id === theme;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isActive}
                        aria-label={opt.ariaLabel}
                        onClick={() => {
                          setTheme(opt.id);
                          setThemeMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors ${isActive
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <span className={`w-4 h-4 rounded-full ${opt.swatch} shrink-0 shadow-sm`} />
                          <span>{opt.label}</span>
                        </span>
                        {isActive && <Check className="w-3.5 h-3.5 text-brand-600 dark:text-brand-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="w-px h-4 bg-slate-300/80 dark:bg-slate-700 mx-0.5" />
              <button
                type="button"
                aria-label={isDarkMode ? "Mod luminos" : "Mod întunecat"}
                onClick={() => setIsDarkMode(!isDarkMode)}
                className="p-1.5 rounded-full text-slate-500 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-700/80 transition-colors"
                title={isDarkMode ? "Mod luminos" : "Mod întunecat"}
              >
                {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>

            {/* Separator */}
            <div className="hidden sm:block w-px h-8 bg-slate-200 dark:bg-slate-700" />

            {/* User Info */}
            <div className="flex items-center gap-3">
              <div className="hidden sm:block text-right">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 leading-tight">{user?.full_name}</p>
                <p className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">
                  {isSuperAdmin() ? 'Admin' : user?.role === 'manager' ? 'Manager' : 'Admin'}
                </p>
              </div>
              {/* Avatar */}
              {user?.avatar_url ? (
                <img
                  src={
                    user.avatar_url.startsWith('http')
                      ? user.avatar_url
                      : `${process.env.REACT_APP_BACKEND_URL || 'http://localhost:8000'}${user.avatar_url}`
                  }
                  alt={user?.full_name}
                  className="w-9 h-9 rounded-full object-cover border-2 border-slate-200 dark:border-slate-700 shadow-sm"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-brand-500 to-brand-600 flex items-center justify-center text-white text-xs font-bold shadow-sm border-2 border-slate-200 dark:border-slate-700">
                  {getInitials(user?.full_name)}
                </div>
              )}
            </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0" data-testid="main-content">
          {children}
        </main>
      </div>
    </div>
  );
};
