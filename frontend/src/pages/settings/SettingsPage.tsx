import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  Bell,
  Check,
  Eye,
  EyeOff,
  Mail,
  Monitor,
  Moon,
  Save,
  Shield,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { M3Button, M3Card } from '../../components/m3/M3Components';
import { useTopBarStore } from '../../store/topBarStore';
import { useThemeStore } from '../../store/themeStore';
import { useAuthStore } from '../../store/authStore';
import { authService } from '../../api/services/auth.service';
import apiClient from '../../api/client';
import type { ApiResponse } from '../../types';

function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err) {
    const resp = (err as { response?: { data?: { error?: string; message?: string } } }).response;
    if (resp?.data?.error) return resp.data.error;
    if (resp?.data?.message) return resp.data.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function SettingsPage() {
  const { theme, setTheme } = useThemeStore();
  const user = useAuthStore((s) => s.user);
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const [notifications, setNotifications] = useState(true);

  useEffect(() => {
    setTopBar({
      title: 'Settings',
      subtitle: 'Manage account profile, display appearance, report delivery, and password',
    });
  }, [setTopBar]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Profile Information */}
        <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
              <UserIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-on-surface">Profile Information</h3>
              <p className="text-xs text-on-surface-variant">Your active staff credentials</p>
            </div>
          </div>

          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Full Name
              </label>
              <input
                value={user?.name || ''}
                readOnly
                className="w-full h-10 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/60 text-sm font-medium text-on-surface cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Email Address
              </label>
              <input
                value={user?.email || ''}
                readOnly
                className="w-full h-10 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/60 text-sm font-medium text-on-surface cursor-not-allowed"
              />
            </div>
          </div>
        </M3Card>

        {/* Display Theme */}
        <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
              <Monitor className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-on-surface">Display Theme</h3>
              <p className="text-xs text-on-surface-variant">
                Choose how the Finance Suite appears on this device
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            {(
              [
                { id: 'light', icon: Sun, label: 'Light Mode', desc: 'Clean bright workspace' },
                { id: 'dark', icon: Moon, label: 'Dark Mode', desc: 'Low-glare dark surfaces' },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const selected = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTheme(opt.id)}
                  className={`relative p-4 rounded-2xl border text-left flex flex-col gap-2 transition-all cursor-pointer ${
                    selected
                      ? 'bg-primary-container/45 border-primary ring-1 ring-primary/25'
                      : 'bg-surface-container-low/70 border-outline-variant/70 hover:bg-surface-container'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                        selected
                          ? 'bg-primary text-on-primary'
                          : 'bg-surface-container-high text-on-surface-variant'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    {selected && (
                      <span className="w-5 h-5 rounded-full bg-primary text-on-primary flex items-center justify-center">
                        <Check className="w-3 h-3" strokeWidth={2.5} />
                      </span>
                    )}
                  </div>
                  <div>
                    <div className={`text-sm font-bold ${selected ? 'text-primary' : 'text-on-surface'}`}>
                      {opt.label}
                    </div>
                    <div className="text-[11px] text-on-surface-variant">{opt.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </M3Card>

        {/* Reporting Configuration */}
        <ReportingSettings />

        {/* Security / Change Password */}
        <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-on-surface">Security</h3>
              <p className="text-xs text-on-surface-variant">Update your account password</p>
            </div>
          </div>

          <ChangePasswordForm />
        </M3Card>

        {/* Preferences */}
        <M3Card variant="elevated" className="p-5 sm:p-6 space-y-3 lg:col-span-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <h3 className="text-base font-bold text-on-surface">Preferences</h3>
              <p className="text-xs text-on-surface-variant">Notification and alert settings</p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 p-3.5 rounded-2xl bg-surface-container-low">
            <div>
              <div className="text-sm font-semibold text-on-surface">Email Notifications</div>
              <div className="text-xs text-on-surface-variant">
                Receive weekly financial summaries and activity digests.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={notifications}
              aria-label="Toggle email notifications"
              onClick={() => setNotifications((prev) => !prev)}
              className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                notifications
                  ? 'bg-primary'
                  : 'bg-surface-container-highest border border-outline-variant'
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-surface-container-lowest shadow-xs transition-transform ${
                  notifications ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </M3Card>
      </div>
    </div>
  );
}

function ReportingSettings() {
  const { data: settingRes, isLoading } = useQuery({
    queryKey: ['setting', 'DAILY_REPORT_EMAIL'],
    queryFn: () => apiClient.get<ApiResponse<{ value: string }>>('/settings/DAILY_REPORT_EMAIL'),
  });

  const remoteEmail = settingRes?.data?.data?.value ?? '';
  const [draftEmail, setDraftEmail] = useState<string | null>(null);
  const localEmail = draftEmail ?? remoteEmail;

  const mutation = useMutation({
    mutationFn: (val: string) =>
      apiClient.post('/settings', { key: 'DAILY_REPORT_EMAIL', value: val }),
    onSuccess: () => toast.success('Report email updated'),
    onError: () => toast.error('Failed to update email'),
  });

  return (
    <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
          <Mail className="w-5 h-5" />
        </div>
        <div>
          <h3 className="text-base font-bold text-on-surface">Reporting Configuration</h3>
          <p className="text-xs text-on-surface-variant">
            Recipient address for scheduled 7:00 PM daily financial reports
          </p>
        </div>
      </div>

      <div className="space-y-3.5">
        <div>
          <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
            Report Recipient Email
          </label>
          <input
            type="email"
            value={localEmail}
            onChange={(e) => setDraftEmail(e.target.value)}
            disabled={isLoading}
            placeholder="admin@institute.com"
            className="w-full h-10 px-3.5 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
          />
        </div>

        <M3Button
          variant="filled"
          size="md"
          fullWidth
          disabled={mutation.isPending || !localEmail.trim()}
          onClick={() => mutation.mutate(localEmail.trim())}
        >
          <Save className="w-4 h-4" />
          <span>{mutation.isPending ? 'Saving...' : 'Save Configuration'}</span>
        </M3Button>
      </div>
    </M3Card>
  );
}

function ChangePasswordForm() {
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [isPending, setIsPending] = useState(false);

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPass || !newPass) {
      toast.error('Please fill in both password fields');
      return;
    }
    if (newPass.length < 6) {
      toast.error('New password must be at least 6 characters');
      return;
    }

    setIsPending(true);
    try {
      await authService.changePassword({ oldPassword: oldPass, newPassword: newPass });
      toast.success('Password updated successfully');
      setOldPass('');
      setNewPass('');
    } catch (err: unknown) {
      toast.error(getApiErrorMessage(err, 'Failed to update password'));
    } finally {
      setIsPending(false);
    }
  };

  return (
    <form onSubmit={handleUpdate} className="space-y-3.5">
      <div>
        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
          Current Password
        </label>
        <div className="relative">
          <input
            type={showOld ? 'text' : 'password'}
            value={oldPass}
            onChange={(e) => setOldPass(e.target.value)}
            placeholder="Enter current password"
            className="w-full h-10 pl-3.5 pr-10 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
          />
          <button
            type="button"
            onClick={() => setShowOld((v) => !v)}
            aria-label={showOld ? 'Hide current password' : 'Show current password'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            {showOld ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
          New Password
        </label>
        <div className="relative">
          <input
            type={showNew ? 'text' : 'password'}
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            placeholder="Minimum 6 characters"
            className="w-full h-10 pl-3.5 pr-10 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
          />
          <button
            type="button"
            onClick={() => setShowNew((v) => !v)}
            aria-label={showNew ? 'Hide new password' : 'Show new password'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <M3Button type="submit" variant="filled" size="md" fullWidth disabled={isPending}>
        {isPending ? 'Updating Password...' : 'Update Password'}
      </M3Button>
    </form>
  );
}
