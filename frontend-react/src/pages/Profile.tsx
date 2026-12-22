import { useRef, useState } from 'react';
import {
  changePassword,
  removeAvatar,
  updateCurrentUser,
  uploadAvatar,
} from '../api/api';
import { useAuth } from '../context/AuthContext';
import MediaImage from '../components/MediaImage';
import BuyerLocationEditor from '../components/BuyerLocationEditor';
import { Button, Card, Field, Input, PageHeader } from '../components/ui';
import toast from 'react-hot-toast';

const Profile = () => {
  const { user, refreshUser } = useAuth();
  const [formData, setFormData] = useState({
    email: user?.email || '',
    old_password: '',
    new_password: '',
  });
  const [savingEmail, setSavingEmail] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const getError = (error: any, fallback: string) =>
    error?.response?.data?.error || error?.response?.data?.detail || fallback;

  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Avatar must be a JPG, PNG, or WEBP image');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Avatar must be 2MB or smaller');
      return;
    }
    setSavingAvatar(true);
    try {
      await uploadAvatar(file);
      await refreshUser();
      toast.success('Profile photo updated');
    } catch (error: any) {
      toast.error(getError(error, 'Failed to upload profile photo'));
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!user?.avatar_url || !confirm('Remove your profile photo?')) return;
    setSavingAvatar(true);
    try {
      await removeAvatar();
      await refreshUser();
      toast.success('Profile photo removed');
    } catch (error: any) {
      toast.error(getError(error, 'Failed to remove profile photo'));
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleUpdateEmail = async () => {
    if (!formData.email.trim()) {
      toast.error('Email is required');
      return;
    }
    setSavingEmail(true);
    try {
      await updateCurrentUser({ email: formData.email.trim() });
      await refreshUser();
      toast.success('Email updated');
    } catch (error: any) {
      toast.error(getError(error, 'Failed to update email'));
    } finally {
      setSavingEmail(false);
    }
  };

  const handleChangePassword = async () => {
    if (!formData.old_password || !formData.new_password) {
      toast.error('Please fill both password fields');
      return;
    }
    setSavingPassword(true);
    try {
      await changePassword({
        old_password: formData.old_password,
        new_password: formData.new_password,
      });
      setFormData((prev) => ({ ...prev, old_password: '', new_password: '' }));
      toast.success('Password changed');
    } catch (error: any) {
      toast.error(getError(error, 'Failed to change password'));
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Profile" description="Manage your account details and password." icon="user" />

      <div className="space-y-6">
        <Card className="p-6">
          <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">Profile photo</h2>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-400 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
              {user?.avatar_url ? (
                <MediaImage
                  src={user.avatar_url}
                  alt={user.username}
                  className="h-full w-full object-cover"
                  onRefresh={refreshUser}
                  fallback={
                    <span className="text-2xl font-semibold text-slate-500 dark:text-slate-400">
                      {user?.username?.charAt(0).toUpperCase() || 'U'}
                    </span>
                  }
                />
              ) : (
                <span className="text-2xl font-semibold text-slate-500 dark:text-slate-400">
                  {user?.username?.charAt(0).toUpperCase() || 'U'}
                </span>
              )}
            </div>
            <div>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                JPG, PNG, or WEBP. Maximum 2MB.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleAvatarChange}
                />
                <Button
                  variant="outline"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={savingAvatar}
                  icon="user"
                >
                  {savingAvatar ? 'Uploading...' : 'Upload photo'}
                </Button>
                {user?.avatar_url && (
                  <Button
                    variant="ghost"
                    onClick={handleRemoveAvatar}
                    disabled={savingAvatar}
                    className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950"
                  >
                    Remove
                  </Button>
                )}
              </div>
            </div>
          </div>
        </Card>

        {user?.role === 'BUYER' && <BuyerLocationEditor />}

        <Card className="p-6">
          <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">Account information</h2>
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Username
                </label>
                <p className="mt-1 font-medium text-slate-900 dark:text-white">{user?.username}</p>
              </div>
              <div>
                <label className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Role
                </label>
                <p className="mt-1">
                  <span className="inline-flex rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-600/20 dark:bg-blue-950 dark:text-blue-300">
                    {user?.role}
                  </span>
                </p>
              </div>
            </div>
            <Field label="Email">
              <Input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              />
            </Field>
            <Button onClick={handleUpdateEmail} disabled={savingEmail}>
              {savingEmail ? 'Saving...' : 'Update email'}
            </Button>
          </div>
        </Card>

        <Card className="p-6">
          <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">Change password</h2>
          <div className="space-y-4">
            <Field label="Current password">
              <Input
                type="password"
                value={formData.old_password}
                onChange={(e) => setFormData({ ...formData, old_password: e.target.value })}
                placeholder="Enter current password"
              />
            </Field>
            <Field label="New password">
              <Input
                type="password"
                value={formData.new_password}
                onChange={(e) => setFormData({ ...formData, new_password: e.target.value })}
                placeholder="Enter new password"
              />
            </Field>
            <Button onClick={handleChangePassword} disabled={savingPassword}>
              {savingPassword ? 'Saving...' : 'Change password'}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
};

export default Profile;
