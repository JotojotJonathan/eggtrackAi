import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import Icon from '../components/Icon';
import Brand from '../components/Brand';
import { Button, Field, Input } from '../components/ui';
import toast from 'react-hot-toast';

const Login = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await login(username, password);
      toast.success('Welcome back');
      navigate('/dashboard');
    } catch {
      toast.error('Invalid username or password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 lg:grid lg:grid-cols-2">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-emerald-950 p-12 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500 text-white">
            <Icon name="egg" className="h-5 w-5" strokeWidth={2} />
          </span>
          <div className="leading-tight">
            <p className="text-lg font-bold tracking-tight">EggTrack</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-300">Poultry Ops</p>
          </div>
        </div>

        <div className="max-w-md">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300">Farm to doorstep</p>
          <h1 className="mt-4 text-4xl font-bold leading-tight tracking-tight">
            One workspace for production, orders, and deliveries.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-emerald-100/80">
            Track daily egg counts, manage buyer orders, dispatch deliveries, and keep inventory accurate in real time.
          </p>
          <div className="mt-8 space-y-3 text-sm text-emerald-50/90">
            {[
              ['egg', 'Daily production by size and grade'],
              ['orders', 'Order approvals and payment tracking'],
              ['truck', 'Delivery dispatch with proof of delivery'],
              ['trendingUp', 'Forecasts and inventory alerts'],
            ].map(([icon, label]) => (
              <div key={label} className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10">
                  <Icon name={icon as 'egg'} className="h-4 w-4" />
                </span>
                {label}
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs text-emerald-200/60">Corazon, San Miguel, Bohol</p>
      </aside>

      <main className="flex min-h-screen items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Brand />
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Sign in</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Enter your credentials to access your workspace.
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            <Field label="Username" required>
              <Input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                autoComplete="username"
                required
              />
            </Field>

            <Field label="Password" required>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                autoComplete="current-password"
                required
              />
            </Field>

            <Button type="submit" size="lg" disabled={loading} className="w-full">
              {loading ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
            New buyer?{' '}
            <Link to="/register" className="font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400">
              Create an account
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
};

export default Login;
