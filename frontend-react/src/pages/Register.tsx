import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { registerBuyer } from '../api/api';
import { provinces, barangays, provincesList } from '../data/philippines';
import Icon from '../components/Icon';
import Brand from '../components/Brand';
import { Button, Field, Input, Select } from '../components/ui';
import {
  PHONE_NUMBER_ERROR,
  isValidPhoneNumber,
  sanitizePhoneNumberInput,
} from '../utils/phone';

const STEPS = ['Account', 'Personal', 'Address'];

const Register = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    confirm_password: '',
    email: '',
    name: '',
    phone: '',
    province: 'Bohol',
    municipality: '',
    barangay: '',
    purok: '',
    landmark: '',
  });

  const municipalities = formData.province ? provinces[formData.province] || [] : [];
  const barangayList = formData.municipality ? barangays[formData.municipality] || [] : [];

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    if (name === 'province') {
      setFormData({ ...formData, province: value, municipality: '', barangay: '' });
    } else if (name === 'municipality') {
      setFormData({ ...formData, municipality: value, barangay: '' });
    } else if (name === 'phone') {
      setFormData({ ...formData, phone: sanitizePhoneNumberInput(value) });
    } else {
      setFormData({ ...formData, [name]: value });
    }
  };

  const nextStep = () => {
    if (step === 1) {
      if (!formData.username || !formData.password || !formData.email) {
        toast.error('Please fill all account fields');
        return;
      }
      if (formData.password !== formData.confirm_password) {
        toast.error('Passwords do not match');
        return;
      }
      if (formData.password.length < 6) {
        toast.error('Password must be at least 6 characters');
        return;
      }
    } else if (step === 2) {
      if (!formData.name || !formData.phone) {
        toast.error('Please fill name and phone');
        return;
      }
      if (!isValidPhoneNumber(formData.phone)) {
        toast.error(PHONE_NUMBER_ERROR);
        return;
      }
    }
    setStep(step + 1);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.province || !formData.municipality || !formData.barangay) {
      toast.error('Please complete address');
      return;
    }
    if (!isValidPhoneNumber(formData.phone)) {
      toast.error(PHONE_NUMBER_ERROR);
      return;
    }

    setLoading(true);
    try {
      await registerBuyer({
        username: formData.username,
        password: formData.password,
        email: formData.email,
        name: formData.name,
        phone: formData.phone,
        province: formData.province,
        municipality: formData.municipality,
        barangay: formData.barangay,
        purok: formData.purok,
        landmark: formData.landmark,
      });
      toast.success('Registration successful. You can now sign in.');
      setTimeout(() => navigate('/login'), 1200);
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 lg:grid lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <aside className="relative hidden flex-col justify-between bg-emerald-950 p-12 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500 text-white">
            <Icon name="egg" className="h-5 w-5" strokeWidth={2} />
          </span>
          <div className="leading-tight">
            <p className="text-lg font-bold tracking-tight">EggTrack</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-300">Poultry Ops</p>
          </div>
        </div>

        <div className="max-w-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300">Buyer account</p>
          <h1 className="mt-4 text-4xl font-bold leading-tight tracking-tight">
            Fresh eggs, delivered to your doorstep.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-emerald-100/80">
            Create an account to place orders, track deliveries, and receive updates from the farm.
          </p>
          <div className="mt-8 space-y-3 text-sm text-emerald-50/90">
            {[
              ['inventory', 'Live stock by egg size and grade'],
              ['wallet', 'Transparent pricing per piece or tray'],
              ['truck', 'Delivery updates and proof of delivery'],
            ].map(([icon, label]) => (
              <div key={label} className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10">
                  <Icon name={icon as 'inventory'} className="h-4 w-4" />
                </span>
                {label}
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs text-emerald-200/60">Corazon, San Miguel, Bohol</p>
      </aside>

      <main className="flex min-h-screen items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-lg">
          <div className="mb-8 lg:hidden">
            <Brand />
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Create buyer account</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Complete the three steps below to get started.
          </p>

          <div className="mt-7 flex items-center">
            {STEPS.map((label, index) => {
              const number = index + 1;
              const active = step === number;
              const done = step > number;
              return (
                <div key={label} className="flex flex-1 items-center last:flex-none">
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold ${
                        done
                          ? 'bg-emerald-600 text-white'
                          : active
                            ? 'bg-emerald-50 text-emerald-700 ring-2 ring-emerald-500 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {done ? <Icon name="check" className="h-3.5 w-3.5" /> : number}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        active || done
                          ? 'text-slate-900 dark:text-white'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {label}
                    </span>
                  </div>
                  {index < STEPS.length - 1 && (
                    <span
                      className={`mx-3 h-px flex-1 ${
                        done ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    />
                  )}
                </div>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            {step === 1 && (
              <div className="space-y-4">
                <Field label="Username" required>
                  <Input
                    type="text"
                    name="username"
                    value={formData.username}
                    onChange={handleChange}
                    placeholder="Choose a username"
                    autoComplete="username"
                    required
                  />
                </Field>
                <Field label="Email" required>
                  <Input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                  />
                </Field>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Password" required>
                    <Input
                      type="password"
                      name="password"
                      value={formData.password}
                      onChange={handleChange}
                      placeholder="Min. 6 characters"
                      autoComplete="new-password"
                      required
                    />
                  </Field>
                  <Field label="Confirm password" required>
                    <Input
                      type="password"
                      name="confirm_password"
                      value={formData.confirm_password}
                      onChange={handleChange}
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                      required
                    />
                  </Field>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <Field label="Full name" required>
                  <Input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="Juan Dela Cruz"
                    autoComplete="name"
                    required
                  />
                </Field>
                <Field label="Phone number" hint="11 digits, starting with 09" required>
                  <Input
                    type="tel"
                    name="phone"
                    value={formData.phone}
                    onChange={handleChange}
                    placeholder="09171234567"
                    autoComplete="tel"
                    inputMode="numeric"
                    maxLength={11}
                    pattern="09[0-9]{9}"
                    title={PHONE_NUMBER_ERROR}
                    required
                  />
                </Field>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <Field label="Province" required>
                  <Select name="province" value={formData.province} onChange={handleChange} required>
                    <option value="">Select province</option>
                    {provincesList.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </Select>
                </Field>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Municipality / City" required>
                    <Select
                      name="municipality"
                      value={formData.municipality}
                      onChange={handleChange}
                      disabled={!formData.province}
                      required
                    >
                      <option value="">Select municipality</option>
                      {municipalities.map((m) => (
                        <option key={m}>{m}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Barangay" required>
                    <Select
                      name="barangay"
                      value={formData.barangay}
                      onChange={handleChange}
                      disabled={!formData.municipality}
                      required
                    >
                      <option value="">Select barangay</option>
                      {barangayList.map((b) => (
                        <option key={b}>{b}</option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label="Purok / Street">
                    <Input
                      type="text"
                      name="purok"
                      value={formData.purok}
                      onChange={handleChange}
                      placeholder="e.g. Purok 3"
                    />
                  </Field>
                  <Field label="Landmark" hint="Optional">
                    <Input
                      type="text"
                      name="landmark"
                      value={formData.landmark}
                      onChange={handleChange}
                      placeholder="Near barangay hall"
                    />
                  </Field>
                </div>
              </div>
            )}

            <div className="mt-6 flex gap-2">
              {step > 1 && (
                <Button type="button" variant="outline" size="lg" icon="arrowLeft" onClick={() => setStep(step - 1)}>
                  Back
                </Button>
              )}
              {step < 3 ? (
                <Button type="button" size="lg" className="flex-1" onClick={nextStep}>
                  Continue
                  <Icon name="arrowRight" className="h-4 w-4" />
                </Button>
              ) : (
                <Button type="submit" size="lg" disabled={loading} className="flex-1">
                  {loading ? 'Creating account...' : 'Create account'}
                </Button>
              )}
            </div>
          </form>

          <p className="mt-5 text-center text-sm text-slate-500 dark:text-slate-400">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
};

export default Register;
