import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { createStaffAccount, getUsers, resetUserPassword } from '../../api/api';
import type { StaffMember } from '../../api/api';
import MediaImage from '../../components/MediaImage';
import SearchBar from '../../components/SearchBar';
import Pagination from '../../components/Pagination';
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
} from '../../components/ui';
import Icon from '../../components/Icon';
import {
  PHONE_NUMBER_ERROR,
  isValidPhoneNumber,
  sanitizePhoneNumberInput,
} from '../../utils/phone';

const roleStyles: Record<string, string> = {
  ADMIN: 'bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-950 dark:text-red-300 dark:ring-red-400/20',
  WORKER: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-400/20',
  DELIVERY: 'bg-blue-50 text-blue-700 ring-blue-600/20 dark:bg-blue-950 dark:text-blue-300 dark:ring-blue-400/20',
  BUYER: 'bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-400/20',
};

const AdminUsers = () => {
  const [users, setUsers] = useState<StaffMember[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetTarget, setResetTarget] = useState<StaffMember | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetting, setResetting] = useState(false);
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    first_name: '',
    last_name: '',
    phone: '',
    role: 'WORKER' as 'WORKER' | 'DELIVERY' | 'ADMIN',
  });

  const itemsPerPage = 10;

  useEffect(() => {
    loadUsers();
  }, []);

  const filtered = useMemo(() => {
    let result = [...users];
    if (search) {
      const s = search.toLowerCase();
      result = result.filter(
        (u) =>
          u.username.toLowerCase().includes(s) ||
          u.email?.toLowerCase().includes(s) ||
          `${u.first_name || ''} ${u.last_name || ''}`.toLowerCase().includes(s)
      );
    }
    if (roleFilter) result = result.filter((u) => u.role === roleFilter);
    return result;
  }, [search, roleFilter, users]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, roleFilter]);

  const loadUsers = async () => {
    try {
      const res = await getUsers();
      setUsers(res.data);
    } catch {
      toast.error('Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!formData.username || !formData.password) {
      toast.error('Username and password are required');
      return;
    }
    if (!formData.first_name && !formData.last_name) {
      toast.error('First name or last name is required');
      return;
    }
    if (formData.phone && !isValidPhoneNumber(formData.phone)) {
      toast.error(PHONE_NUMBER_ERROR);
      return;
    }
    setSaving(true);
    try {
      await createStaffAccount({
        username: formData.username,
        email: formData.email,
        password: formData.password,
        first_name: formData.first_name,
        last_name: formData.last_name,
        phone: formData.phone,
        role: formData.role,
      });
      toast.success('Account created');
      setShowModal(false);
      setFormData({
        username: '',
        email: '',
        password: '',
        first_name: '',
        last_name: '',
        phone: '',
        role: 'WORKER',
      });
      await loadUsers();
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to create account');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!resetTarget) return;
    if (resetPassword.length < 8) {
      toast.error('Temporary password must be at least 8 characters');
      return;
    }
    setResetting(true);
    try {
      await resetUserPassword(resetTarget.id, resetPassword);
      toast.success(`Password reset for ${resetTarget.username}`);
      setResetTarget(null);
      setResetPassword('');
    } catch (error: any) {
      toast.error(error.response?.data?.error || 'Failed to reset password');
    } finally {
      setResetting(false);
    }
  };

  const totalPages = Math.ceil(filtered.length / itemsPerPage);
  const paginated = filtered.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div>
      <PageHeader
        title="Users"
        description="Staff accounts and access roles."
        icon="user"
        actions={
          <Button icon="plus" onClick={() => setShowModal(true)}>
            Create staff account
          </Button>
        }
      />

      <Card className="mb-5 p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <SearchBar value={search} onChange={setSearch} placeholder="Search users..." />
          <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
            <option value="">All roles</option>
            <option value="ADMIN">Admin</option>
            <option value="WORKER">Worker</option>
            <option value="DELIVERY">Delivery</option>
            <option value="BUYER">Buyer</option>
          </Select>
        </div>
      </Card>

      {loading ? (
        <Spinner label="Loading users..." />
      ) : paginated.length === 0 ? (
        <Card>
          <EmptyState icon="user" title="No users found" description="Try a different search or role filter." />
        </Card>
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                    <th className="px-4 py-3">User</th>
                    <th className="hidden px-4 py-3 lg:table-cell">Contact</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginated.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            {u.avatar_url ? (
                              <MediaImage
                                src={u.avatar_url}
                                alt={u.username}
                                className="h-full w-full object-cover"
                                onRefresh={loadUsers}
                                fallback={<Icon name="user" className="h-4 w-4" />}
                              />
                            ) : (
                              <Icon name="user" className="h-4 w-4" />
                            )}
                          </span>
                          <div>
                            <p className="font-medium text-slate-900 dark:text-white">{u.username}</p>
                            <p className="text-xs text-slate-400 dark:text-slate-500">
                              {[u.first_name, u.last_name].filter(Boolean).join(' ') || 'No name'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 text-slate-600 dark:text-slate-300 lg:table-cell">
                        <p>{u.email || '-'}</p>
                        {u.phone && <p className="text-xs text-slate-400 dark:text-slate-500">{u.phone}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
                            roleStyles[u.role ?? 'WORKER'] || roleStyles.WORKER
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setResetTarget(u);
                            setResetPassword('');
                          }}
                        >
                          Reset password
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} />
        </>
      )}

      {resetTarget && (
        <Modal
          title="Reset password"
          description={`Set a new temporary password for ${resetTarget.username}.`}
          onClose={() => {
            setResetTarget(null);
            setResetPassword('');
          }}
          footer={
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setResetTarget(null);
                  setResetPassword('');
                }}
              >
                Cancel
              </Button>
              <Button onClick={handleResetPassword} disabled={resetting} icon="check">
                {resetting ? 'Resetting...' : 'Reset password'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <Field
              label="New temporary password"
              required
              hint="Share this password securely. The user can change it from Profile."
            >
              <Input
                type="text"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                autoComplete="new-password"
              />
            </Field>
          </div>
        </Modal>
      )}

      {showModal && (
        <Modal
          title="Create staff account"
          description="Staff can sign in with the username and password you set."
          onClose={() => setShowModal(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setShowModal(false)}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={saving} icon="check">
                {saving ? 'Creating...' : 'Create account'}
              </Button>
            </>
          }
        >
          <div className="space-y-4">
            <Field label="Role" required>
              <Select
                value={formData.role}
                onChange={(e) =>
                  setFormData({ ...formData, role: e.target.value as 'WORKER' | 'DELIVERY' | 'ADMIN' })
                }
              >
                <option value="WORKER">Farm worker</option>
                <option value="DELIVERY">Delivery staff</option>
                <option value="ADMIN">Administrator</option>
              </Select>
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="First name">
                <Input
                  type="text"
                  value={formData.first_name}
                  onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                />
              </Field>
              <Field label="Last name">
                <Input
                  type="text"
                  value={formData.last_name}
                  onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Username" required>
              <Input
                type="text"
                value={formData.username}
                onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                autoComplete="username"
              />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Email">
                <Input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  autoComplete="email"
                />
              </Field>
              <Field label="Phone" hint="Optional, 11 digits starting with 09">
                <Input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) =>
                    setFormData({ ...formData, phone: sanitizePhoneNumberInput(e.target.value) })
                  }
                  placeholder="09171234567"
                  inputMode="numeric"
                  maxLength={11}
                  pattern="09[0-9]{9}"
                  title={PHONE_NUMBER_ERROR}
                />
              </Field>
            </div>
            <Field label="Password" required hint="Minimum 8 characters recommended.">
              <Input
                type="password"
                value={formData.password}
                onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                autoComplete="new-password"
              />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default AdminUsers;
