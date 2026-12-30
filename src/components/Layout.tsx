import React, { useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Clock,
  CalendarOff,
  Wallet,
  FileText,
  CalendarDays,
  BarChart3,
  Settings,
  ShieldCheck,
  Search,
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Globe,
  UserCircle,
  CheckCheck,
  Menu,
  X,
  Percent,
} from 'lucide-react';
import { AuthUser, BootstrapData, NavTab, NotificationItem } from '../types';
import { api } from '../lib/api';
import { cn, formatPeriod, formatRelativeTime } from '../lib/format';
import { Avatar, CountryBadge } from './CountryBadge';
import { CompanyLogo } from './CompanyLogo';
import { OFFICIAL_BRANDING } from '../config/branding';

interface LayoutProps {
  user: AuthUser;
  bootstrap: BootstrapData;
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  selectedCountry: string;
  onCountryChange: (c: string) => void;
  onLogout: () => void;
  onOpenEmployee: (empId: number) => void;
  children: React.ReactNode;
}

const ADMIN_NAV: { id: NavTab; label: string; icon: React.ComponentType<any>; roles?: string[] }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'attendance', label: 'Attendance', icon: Clock },
  { id: 'leaves', label: 'Leave Management', icon: CalendarOff },
  { id: 'payroll', label: 'Payroll', icon: Wallet, roles: ['GLOBAL_ADMIN', 'HR_INDIA', 'HR_PAKISTAN', 'MANAGER'] },
  { id: 'structures', label: 'Salary Structures', icon: Percent, roles: ['GLOBAL_ADMIN', 'HR_INDIA', 'HR_PAKISTAN'] },
  { id: 'payslips', label: 'Payslips', icon: FileText },
  { id: 'holidays', label: 'Holiday Calendar', icon: CalendarDays },
  { id: 'reports', label: 'Reports & Analytics', icon: BarChart3, roles: ['GLOBAL_ADMIN', 'HR_INDIA', 'HR_PAKISTAN', 'MANAGER'] },
  { id: 'settings', label: 'Settings', icon: Settings, roles: ['GLOBAL_ADMIN', 'HR_INDIA', 'HR_PAKISTAN'] },
  { id: 'users', label: 'User & Role Management', icon: ShieldCheck, roles: ['GLOBAL_ADMIN'] },
];

const ESS_NAV: { id: NavTab; label: string; icon: React.ComponentType<any> }[] = [
  { id: 'ess', label: 'My Workspace', icon: UserCircle },
  { id: 'attendance', label: 'My Attendance', icon: Clock },
  { id: 'leaves', label: 'My Leave', icon: CalendarOff },
  { id: 'payslips', label: 'My Payslips', icon: FileText },
  { id: 'holidays', label: 'Holiday Calendar', icon: CalendarDays },
];

export const Layout: React.FC<LayoutProps> = ({
  user,
  bootstrap,
  activeTab,
  onTabChange,
  selectedCountry,
  onCountryChange,
  onLogout,
  onOpenEmployee,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<any | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const isEmployeeOnly = user.role === 'EMPLOYEE';
  const navItems = isEmployeeOnly
    ? ESS_NAV
    : ADMIN_NAV.filter(item => !item.roles || item.roles.includes(user.role));

  const countryLocked = user.role === 'HR_INDIA' || user.role === 'HR_PAKISTAN' || isEmployeeOnly;

  const loadNotifications = async () => {
    try {
      const res = await api<{ notifications: NotificationItem[]; unread_count: number }>('/api/users/notifications');
      setNotifications(res.notifications);
      setUnreadCount(res.unread_count);
    } catch {
      // ignore silent failure
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [activeTab]);

  // Global Search debounce
  useEffect(() => {
    if (searchTerm.trim().length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await api(`/api/dashboard/search?q=${encodeURIComponent(searchTerm)}&country=${selectedCountry}`);
        setSearchResults(res);
        setSearchOpen(true);
      } catch {
        // ignore
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [searchTerm, selectedCountry]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const markAllRead = async () => {
    await api('/api/users/notifications/mark-read', { method: 'POST', body: '{}' });
    loadNotifications();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0F172A] text-slate-300 select-none">
      {/* Brand header — Official extracted logo preserved on white surface */}
      <div className="h-16 px-3.5 flex items-center justify-between border-b border-slate-800/90 shrink-0 gap-2">
        {!collapsed ? (
          <div className="min-w-0 flex-1 flex items-center">
            <CompanyLogo size="sm" onDark className="w-full justify-center py-1 px-2" />
          </div>
        ) : (
          <div className="mx-auto bg-white rounded px-1 py-1">
            <img
              src={OFFICIAL_BRANDING.logoUrl}
              alt={OFFICIAL_BRANDING.companyName}
              className="h-3.5 w-auto object-contain"
            />
          </div>
        )}
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1 text-slate-400 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
        {!collapsed && (
          <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            {isEmployeeOnly ? 'Self-Service' : 'Workspace'}
          </div>
        )}
        {navItems.map(item => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onTabChange(item.id);
                setMobileOpen(false);
              }}
              title={collapsed ? item.label : undefined}
              className={cn(
                'w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] font-medium transition-colors cursor-pointer',
                active
                  ? 'bg-slate-800 text-white border-l-2 border-blue-500 pl-2'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
              )}
            >
              <Icon className={cn('w-4 h-4 shrink-0', active ? 'text-blue-400' : 'text-slate-400')} />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}

        {/* Quick switch to ESS if user also has an employee record */}
        {!isEmployeeOnly && user.employee_id && (
          <div className="pt-4 mt-4 border-t border-slate-800">
            {!collapsed && (
              <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Personal
              </div>
            )}
            <button
              onClick={() => {
                onTabChange('ess');
                setMobileOpen(false);
              }}
              className={cn(
                'w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] font-medium transition-colors cursor-pointer',
                activeTab === 'ess'
                  ? 'bg-slate-800 text-white border-l-2 border-blue-500 pl-2'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
              )}
            >
              <UserCircle className="w-4 h-4 shrink-0" />
              {!collapsed && <span className="truncate">Employee Self-Service</span>}
            </button>
          </div>
        )}
      </nav>

      {/* Collapse toggle */}
      <div className="hidden lg:flex items-center justify-between px-3 py-2.5 border-t border-slate-800 text-[11px] text-slate-400">
        {!collapsed && (
          <span className="truncate">
            IN (INR ₹) · PK (PKR ₨)
          </span>
        )}
        <button
          onClick={() => setCollapsed(c => !c)}
          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F7F9]">
      {/* Desktop Sidebar */}
      <aside className={cn('hidden lg:block shrink-0 transition-all duration-200 no-print sticky top-0 h-screen', collapsed ? 'w-[60px]' : 'w-[236px]')}>
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-[240px] h-full">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:bg-slate-100 rounded-md"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="hidden md:block shrink-0 max-w-[260px]">
              <div className="text-[11px] font-bold text-slate-900 leading-tight truncate tracking-tight" title={OFFICIAL_BRANDING.companyName}>
                {OFFICIAL_BRANDING.companyName}
              </div>
              <div className="text-[10px] text-slate-500">
                Multi-Country HR &amp; Payroll
              </div>
            </div>

            <div className="hidden md:block h-6 w-px bg-slate-200" />

            {/* Country Selector */}
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 shrink-0">
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              {countryLocked ? (
                <span className="text-[12px] font-medium text-slate-700">
                  {selectedCountry === 'IN' ? 'India (INR ₹)' : 'Pakistan (PKR ₨)'}
                </span>
              ) : (
                <select
                  value={selectedCountry}
                  onChange={e => onCountryChange(e.target.value)}
                  className="bg-transparent text-[12px] font-medium text-slate-800 focus:outline-none cursor-pointer pr-1"
                  aria-label="Select country environment"
                >
                  <option value="ALL">All Countries</option>
                  {bootstrap.countries.map(c => (
                    <option key={c.code} value={c.code}>
                      {c.name} ({c.currency_code} {c.currency_symbol})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Global Search */}
            {!isEmployeeOnly && (
              <div className="relative flex-1 max-w-sm hidden sm:block" ref={searchRef}>
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  onFocus={() => searchResults && setSearchOpen(true)}
                  placeholder="Search employees, payroll runs, holidays..."
                  className="w-full pl-8 pr-3 py-1.5 text-[12px] bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-500 transition-colors"
                />
                {searchOpen && searchResults && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-lg shadow-lg z-40 overflow-hidden max-h-80 overflow-y-auto">
                    {searchResults.employees?.length === 0 && searchResults.payroll_runs?.length === 0 && searchResults.holidays?.length === 0 ? (
                      <div className="p-4 text-[12px] text-slate-500 text-center">No matching records found.</div>
                    ) : (
                      <>
                        {searchResults.employees?.length > 0 && (
                          <div className="p-2 border-b border-slate-100">
                            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Employees</div>
                            {searchResults.employees.map((e: any) => (
                              <button
                                key={e.id}
                                onClick={() => {
                                  onOpenEmployee(e.id);
                                  setSearchOpen(false);
                                  setSearchTerm('');
                                }}
                                className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded hover:bg-slate-50 text-left cursor-pointer"
                              >
                                <Avatar initials={e.avatar_initials} color={e.avatar_color} size="sm" />
                                <div className="min-w-0 flex-1">
                                  <div className="text-[12px] font-medium text-slate-900 truncate">{e.full_name}</div>
                                  <div className="text-[11px] text-slate-500 truncate">{e.designation} · {e.department_name}</div>
                                </div>
                                <CountryBadge code={e.country_code} />
                              </button>
                            ))}
                          </div>
                        )}
                        {searchResults.payroll_runs?.length > 0 && (
                          <div className="p-2 border-b border-slate-100">
                            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Payroll Runs</div>
                            {searchResults.payroll_runs.map((r: any) => (
                              <button
                                key={r.id}
                                onClick={() => {
                                  onTabChange('payroll');
                                  setSearchOpen(false);
                                }}
                                className="w-full flex items-center justify-between px-2 py-1.5 rounded hover:bg-slate-50 text-[12px] cursor-pointer"
                              >
                                <span className="font-medium text-slate-900">{r.run_code}</span>
                                <span className="text-[11px] text-slate-500">{r.currency_code} · {r.status}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        {searchResults.holidays?.length > 0 && (
                          <div className="p-2">
                            <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Holidays</div>
                            {searchResults.holidays.map((h: any) => (
                              <button
                                key={h.id}
                                onClick={() => {
                                  onTabChange('holidays');
                                  setSearchOpen(false);
                                }}
                                className="w-full flex items-center justify-between px-2 py-1.5 rounded hover:bg-slate-50 text-[12px] cursor-pointer"
                              >
                                <span className="text-slate-900">{h.name}</span>
                                <span className="text-[11px] text-slate-500">{h.holiday_date}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Current Payroll Period pill */}
            <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 text-[11px]">
              <span className="text-slate-500">Payroll Period:</span>
              <span className="font-semibold text-slate-800">
                {formatPeriod(bootstrap.organization.current_period_year, bootstrap.organization.current_period_month, false)}
              </span>
            </div>

            {/* Notifications */}
            <div className="relative" ref={notifRef}>
              <button
                onClick={() => setNotifOpen(o => !o)}
                className="relative p-2 text-slate-600 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[14px] h-[14px] px-0.5 bg-blue-600 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-80 bg-white border border-slate-200 rounded-lg shadow-lg z-40 overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-slate-900">Notifications</span>
                    {unreadCount > 0 && (
                      <button onClick={markAllRead} className="text-[11px] text-blue-600 hover:text-blue-800 inline-flex items-center gap-1 cursor-pointer">
                        <CheckCheck className="w-3.5 h-3.5" /> Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-[12px] text-slate-500 text-center">You're all caught up.</div>
                    ) : notifications.map(n => (
                      <button
                        key={n.id}
                        onClick={() => {
                          if (n.link_tab) onTabChange(n.link_tab);
                          setNotifOpen(false);
                        }}
                        className={cn(
                          'w-full text-left px-3.5 py-2.5 hover:bg-slate-50 transition-colors cursor-pointer',
                          !n.is_read && 'bg-blue-50/40'
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[12px] font-medium text-slate-900">{n.title}</span>
                          <span className="text-[10px] text-slate-400 shrink-0">{formatRelativeTime(n.created_at)}</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{n.message}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile menu */}
            <div className="relative" ref={profileRef}>
              <button
                onClick={() => setProfileOpen(o => !o)}
                className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <Avatar
                  initials={user.full_name.split(' ').map(s => s[0]).slice(0, 2).join('').toUpperCase()}
                  color={user.employee?.avatar_color || '#0F172A'}
                  size="sm"
                />
                <div className="hidden md:block text-left">
                  <div className="text-[12px] font-medium text-slate-900 leading-tight">{user.full_name}</div>
                  <div className="text-[10px] text-slate-500 leading-tight">{user.role_meta?.label || user.role}</div>
                </div>
              </button>
              {profileOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-60 bg-white border border-slate-200 rounded-lg shadow-lg z-40 overflow-hidden">
                  <div className="px-3.5 py-3 border-b border-slate-100">
                    <div className="text-[12px] font-semibold text-slate-900">{user.full_name}</div>
                    <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <span className="text-[10px] font-medium px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded border border-slate-200">
                        {user.role_meta?.label || user.role}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        Scope: {user.country_scope}
                      </span>
                    </div>
                  </div>
                  <div className="p-1.5">
                    {user.employee_id && (
                      <button
                        onClick={() => {
                          onTabChange('ess');
                          setProfileOpen(false);
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 text-[12px] text-slate-700 hover:bg-slate-100 rounded cursor-pointer"
                      >
                        <UserCircle className="w-3.5 h-3.5" /> Employee Self-Service
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setProfileOpen(false);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 text-[12px] text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" /> Sign Out & Switch Account
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
