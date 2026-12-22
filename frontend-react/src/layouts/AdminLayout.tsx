import { useState } from 'react';
import { Link, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import NotificationBell from '../components/NotificationBell';
import Brand from '../components/Brand';
import Icon from '../components/Icon';
import MediaImage from '../components/MediaImage';
import type { IconName } from '../components/Icon';

const navItems: { path: string; label: string; icon: IconName }[] = [
  { path: '/admin', label: 'Dashboard', icon: 'dashboard' },
  { path: '/admin/production', label: 'Production', icon: 'egg' },
  { path: '/admin/inventory', label: 'Inventory', icon: 'inventory' },
  { path: '/admin/orders', label: 'Orders', icon: 'orders' },
  { path: '/admin/buyers', label: 'Buyers', icon: 'buyers' },
  { path: '/admin/users', label: 'Users', icon: 'user' },
  { path: '/admin/deliveries', label: 'Deliveries', icon: 'delivery' },
  // { path: '/admin/alerts', label: 'Alerts', icon: 'alerts' },
  // { path: '/admin/forecast', label: 'AI Forecast', icon: 'forecast' },
  { path: '/admin/reports', label: 'Reports', icon: 'reports' },
  { path: '/admin/map', label: 'Delivery Map', icon: 'map' },
  { path: '/admin/settings', label: 'Appearance', icon: 'settings' },
  // { path: '/admin/ratings', label: 'Ratings', icon: 'star' },
];

const AdminLayout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen bg-app-page transition-colors">
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-app-sidebar text-app-sidebar-text transition-transform duration-200 dark:border-slate-800 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-5 dark:border-slate-800">
          <Brand inheritColor />
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-app-sidebar-text hover:bg-app-sidebar-hover lg:hidden"
            aria-label="Close navigation"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>

        <nav className="sidebar-scroll flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] opacity-55">
            Operations
          </p>
          {navItems.map((item) => {
            const active = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-app-sidebar-active text-app-sidebar-active-text'
                    : 'text-app-sidebar-text hover:bg-app-sidebar-hover'
                }`}
              >
                <Icon name={item.icon} className="h-[18px] w-[18px]" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-slate-200 p-4 dark:border-slate-800">
          <div className="mb-3 flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-app-sidebar-hover text-app-sidebar-text">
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
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-app-sidebar-text">{user?.username}</p>
              <p className="text-xs opacity-65">Administrator</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-app-sidebar-text transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-slate-700 dark:hover:border-red-900 dark:hover:bg-red-950 dark:hover:text-red-300"
          >
            <Icon name="logout" className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-app-navbar px-4 text-app-navbar-text dark:border-slate-800 lg:px-8">
          <div className="flex items-center gap-3 lg:hidden">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-app-navbar-text transition hover:bg-app-navbar-hover"
              aria-label="Open navigation"
            >
              <Icon name="menu" className="h-5 w-5" />
            </button>
            <Brand compact />
          </div>
          <div className="hidden lg:block">
            <p className="text-sm font-medium opacity-70">Admin workspace</p>
          </div>
          <div className="flex items-center gap-1.5">
            <Link
              to="/admin/settings"
              className="rounded-lg p-2 text-app-navbar-text transition hover:bg-app-navbar-hover"
              title="Appearance settings"
              aria-label="Appearance settings"
            >
              <Icon name="settings" className="h-5 w-5" />
            </Link>
            <NotificationBell inheritColor />
          </div>
        </header>

        <main className="flex-1 overflow-x-hidden p-4 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
