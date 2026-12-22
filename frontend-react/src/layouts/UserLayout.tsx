import { useState } from 'react';
import { Link, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import NotificationBell from '../components/NotificationBell';
import Brand from '../components/Brand';
import Icon from '../components/Icon';
import MediaImage from '../components/MediaImage';
import type { IconName } from '../components/Icon';

const UserLayout = () => {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, logout, refreshUser } = useAuth();
  const { dark, toggle } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const roleLabel: Record<string, string> = {
    ADMIN: 'Administrator',
    WORKER: 'Farm worker',
    BUYER: 'Buyer',
    DELIVERY: 'Delivery staff',
  };

  const navLink = (to: string, label: string, icon: IconName) => {
    const active = location.pathname === to;
    return (
      <Link
        to={to}
        onClick={() => setMenuOpen(false)}
        className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
          active
            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
        }`}
      >
        <Icon name={icon} className="h-4 w-4" />
        {label}
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 lg:px-6">
          <Brand />

          <nav className="hidden items-center gap-1 md:flex">
            {user?.role === 'BUYER' && navLink('/buyer/welcome', 'Home', 'dashboard')}
            {user?.role === 'BUYER' && navLink('/buyer', 'Order eggs', 'egg')}
            {navLink('/tracking', 'Tracking', 'map')}
            {navLink('/profile', 'Profile', 'user')}
            {user?.role === 'ADMIN' && navLink('/admin', 'Admin', 'settings')}
          </nav>

          <div className="hidden items-center gap-1.5 md:flex">
            <button
              type="button"
              onClick={toggle}
              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label="Toggle theme"
            >
              <Icon name={dark ? 'sun' : 'moon'} className="h-5 w-5" />
            </button>
            <NotificationBell />
            <div className="mx-1 hidden h-6 w-px bg-slate-200 dark:bg-slate-700 lg:block" />
            <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              {user?.avatar_url ? (
                <MediaImage
                  src={user.avatar_url}
                  alt={user.username}
                  className="h-full w-full object-cover"
                  onRefresh={refreshUser}
                  fallback={<Icon name="user" className="h-4 w-4" />}
                />
              ) : (
                <Icon name="user" className="h-4 w-4" />
              )}
            </span>
            <div className="hidden text-right lg:block">
              <p className="text-sm font-semibold leading-tight text-slate-900 dark:text-white">{user?.username}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">{roleLabel[user?.role || ''] || user?.role}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="ml-1 rounded-lg p-2 text-slate-500 transition hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950 dark:hover:text-red-300"
              title="Sign out"
              aria-label="Sign out"
            >
              <Icon name="logout" className="h-5 w-5" />
            </button>
          </div>

          <div className="flex items-center gap-1 md:hidden">
            <button
              type="button"
              onClick={toggle}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
            >
              <Icon name={dark ? 'sun' : 'moon'} className="h-5 w-5" />
            </button>
            <NotificationBell />
            <button
              type="button"
              onClick={() => setMenuOpen(!menuOpen)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Open menu"
            >
              <Icon name={menuOpen ? 'x' : 'menu'} className="h-5 w-5" />
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="border-t border-slate-200 px-4 py-3 md:hidden dark:border-slate-800">
            <div className="mb-3 flex items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                {user?.avatar_url ? (
                  <MediaImage
                    src={user.avatar_url}
                    alt={user.username}
                    className="h-full w-full object-cover"
                    onRefresh={refreshUser}
                    fallback={<Icon name="user" className="h-4 w-4" />}
                  />
                ) : (
                  <Icon name="user" className="h-4 w-4" />
                )}
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{user?.username}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{roleLabel[user?.role || ''] || user?.role}</p>
              </div>
            </div>
            <div className="space-y-1">
              {user?.role === 'BUYER' && navLink('/buyer/welcome', 'Home', 'dashboard')}
              {user?.role === 'BUYER' && navLink('/buyer', 'Order eggs', 'egg')}
              {navLink('/tracking', 'Tracking', 'map')}
              {navLink('/profile', 'Profile', 'user')}
              {user?.role === 'ADMIN' && navLink('/admin', 'Admin', 'settings')}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-red-950"
            >
              <Icon name="logout" className="h-4 w-4" />
              Sign out
            </button>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl p-4 lg:p-6">
        <Outlet />
      </main>
    </div>
  );
};

export default UserLayout;
