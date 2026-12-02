import { useState } from 'react';
import { BookOpen, Briefcase, FileText, LayoutDashboard, LogOut, Search, Sparkles, User } from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';

import BrandLogo from '../components/common/BrandLogo';
import Button from '../components/common/Button';
import { useAuth } from '../hooks/useAuth';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/resumes', label: 'My Resumes', icon: FileText },
  { to: '/jobs', label: 'Jobs', icon: Briefcase },
  { to: '/analyses', label: 'Analyses', icon: Sparkles },
  { to: '/knowledge-search', label: 'Knowledge Search', icon: Search },
  { to: '/profile', label: 'Profile', icon: User },
];

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  }

  const displayName =
    [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim() ||
    user?.email ||
    'Account';

  const navItems = user?.is_staff
    ? [
        ...NAV_ITEMS,
        { to: '/knowledge-base', label: 'Knowledge Base', icon: BookOpen },
      ]
    : NAV_ITEMS;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-6">
            <NavLink to="/dashboard" className="focus-visible:outline-2 focus-visible:outline-indigo-600 rounded-lg">
              <BrandLogo />
            </NavLink>

            <nav aria-label="Main navigation" className="flex items-center gap-1">
              {navItems.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`
                  }
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-slate-900">{displayName}</p>
              <p className="text-xs text-slate-500">{user?.email}</p>
            </div>

            <Button
              variant="secondary"
              onClick={handleLogout}
              isLoading={isLoggingOut}
              className="px-3 py-2 text-xs sm:text-sm"
            >
              {!isLoggingOut && <LogOut className="h-4 w-4" aria-hidden="true" />}
              <span>Sign out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}
