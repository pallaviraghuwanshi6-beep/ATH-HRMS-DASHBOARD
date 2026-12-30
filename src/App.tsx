import React, { useEffect, useState } from 'react';
import { api } from './lib/api';
import { AuthUser, BootstrapData, NavTab } from './types';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { EmployeeProfilePage } from './pages/EmployeeProfilePage';
import { AttendancePage } from './pages/AttendancePage';
import { LeavesPage } from './pages/LeavesPage';
import { PayrollPage } from './pages/PayrollPage';
import { SalaryStructuresPage } from './pages/SalaryStructuresPage';
import { PayslipsPage } from './pages/PayslipsPage';
import { HolidaysPage } from './pages/HolidaysPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { UsersRolesPage } from './pages/UsersRolesPage';
import { EssPortalPage } from './pages/EssPortalPage';

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [selectedCountry, setSelectedCountry] = useState<string>('ALL');
  const [openEmpId, setOpenEmpId] = useState<number | null>(null);

  const loadSession = async () => {
    setAuthLoading(true);
    try {
      const me = await api<{ user: AuthUser }>('/api/auth/me');
      const boot = await api<BootstrapData>('/api/settings/bootstrap');
      setUser(me.user);
      setBootstrap(boot);
      if (me.user.role === 'EMPLOYEE') {
        setActiveTab('ess');
        setSelectedCountry(me.user.employee?.country_code || me.user.country_scope || 'IN');
      } else if (me.user.country_scope && me.user.country_scope !== 'ALL') {
        setSelectedCountry(me.user.country_scope);
        setActiveTab('overview');
      } else {
        setSelectedCountry('ALL');
        setActiveTab('overview');
      }
      setOpenEmpId(null);
    } catch {
      setUser(null);
      setBootstrap(null);
    } finally {
      setAuthLoading(false);
    }
  };

  const refreshBootstrap = async () => {
    const boot = await api<BootstrapData>('/api/settings/bootstrap');
    setBootstrap(boot);
  };

  useEffect(() => {
    loadSession();
  }, []);

  const handleLogout = async () => {
    await api('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setBootstrap(null);
    setOpenEmpId(null);
  };

  const handleTabChange = (tab: NavTab) => {
    setOpenEmpId(null);
    setActiveTab(tab);
  };

  const handleOpenEmployee = (empId: number) => {
    setOpenEmpId(empId);
    setActiveTab('employees');
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F7F9]">
        <div className="flex items-center gap-3 text-slate-600 text-[13px]">
          <div className="w-5 h-5 border-2 border-slate-300 border-t-slate-900 rounded-full animate-spin" />
          Initializing Arts to Hearts Project HRMS...
        </div>
      </div>
    );
  }

  if (!user || !bootstrap) {
    return <LoginPage onSuccess={loadSession} />;
  }

  return (
    <Layout
      user={user}
      bootstrap={bootstrap}
      activeTab={activeTab}
      onTabChange={handleTabChange}
      selectedCountry={selectedCountry}
      onCountryChange={setSelectedCountry}
      onLogout={handleLogout}
      onOpenEmployee={handleOpenEmployee}
    >
      {openEmpId ? (
        <EmployeeProfilePage
          employeeId={openEmpId}
          user={user}
          bootstrap={bootstrap}
          onBack={() => setOpenEmpId(null)}
        />
      ) : activeTab === 'overview' ? (
        <OverviewPage
          selectedCountry={selectedCountry}
          onTabChange={handleTabChange}
          onOpenEmployee={handleOpenEmployee}
        />
      ) : activeTab === 'employees' ? (
        <EmployeesPage
          user={user}
          bootstrap={bootstrap}
          selectedCountry={selectedCountry}
          onOpenEmployee={handleOpenEmployee}
        />
      ) : activeTab === 'attendance' ? (
        <AttendancePage
          user={user}
          bootstrap={bootstrap}
          selectedCountry={selectedCountry}
        />
      ) : activeTab === 'leaves' ? (
        <LeavesPage
          user={user}
          bootstrap={bootstrap}
          selectedCountry={selectedCountry}
        />
      ) : activeTab === 'payroll' ? (
        <PayrollPage
          user={user}
          bootstrap={bootstrap}
          selectedCountry={selectedCountry}
        />
      ) : activeTab === 'structures' ? (
        <SalaryStructuresPage
          user={user}
          bootstrap={bootstrap}
          selectedCountry={selectedCountry}
          onRefreshBootstrap={refreshBootstrap}
        />
      ) : activeTab === 'payslips' ? (
        <PayslipsPage selectedCountry={selectedCountry} />
      ) : activeTab === 'holidays' ? (
        <HolidaysPage
          user={user}
          bootstrap={bootstrap}
          selectedCountry={selectedCountry}
        />
      ) : activeTab === 'reports' ? (
        <ReportsPage selectedCountry={selectedCountry} />
      ) : activeTab === 'settings' ? (
        <SettingsPage
          user={user}
          bootstrap={bootstrap}
          onRefreshBootstrap={refreshBootstrap}
        />
      ) : activeTab === 'users' ? (
        <UsersRolesPage />
      ) : (
        <EssPortalPage user={user} onTabChange={handleTabChange} />
      )}
    </Layout>
  );
}
