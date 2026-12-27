import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import {
  Check,
  Fingerprint,
  Search,
  Shield,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { M3BottomSheet, M3Button, M3Card, M3Chip, M3MetricCard } from '../../components/m3/M3Components';
import { EmptyState } from '../../components/ui/EmptyState';
import { TruncatedText } from '../../components/ui/TruncatedText';
import { useTopBarStore } from '../../store/topBarStore';
import { usePermission } from '../../hooks/usePermission';
import { usersService } from '../../api/services/users.service';
import { rbacService } from '../../api/services/rbac.service';
import type { Role, User } from '../../types';

const createUserSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  roleId: z.string().length(24, 'Select a role'),
});
type CreateUserForm = z.infer<typeof createUserSchema>;

function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err) {
    const resp = (err as { response?: { data?: { error?: string; message?: string } } }).response;
    if (resp?.data?.error) return resp.data.error;
    if (resp?.data?.message) return resp.data.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function UsersPage() {
  const qc = useQueryClient();
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [fingerprintModal, setFingerprintModal] = useState<User | null>(null);
  const [fingerprintKey, setFingerprintKey] = useState('');

  const canManage = usePermission('MANAGE_USERS');
  const canCreate = usePermission(['MANAGE_USERS', 'CREATE_USER']);

  const { data: usersRes, isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: () => usersService.list(),
  });

  const { data: rolesRes } = useQuery({
    queryKey: ['roles'],
    queryFn: () => rbacService.listRoles(),
  });

  const users: User[] = useMemo(() => usersRes?.data?.data ?? [], [usersRes?.data?.data]);
  const roles: Role[] = useMemo(() => rolesRes?.data?.data ?? [], [rolesRes?.data?.data]);

  const getRoleName = (user: User): string => {
    const role = user.roleId;
    if (typeof role === 'object' && role !== null) return role.name;
    return roles.find((r) => r._id === role)?.name ?? '—';
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter === 'active' && !u.isActive) return false;
      if (statusFilter === 'inactive' && u.isActive) return false;
      if (!q) return true;
      const roleName =
        typeof u.roleId === 'object' && u.roleId !== null
          ? u.roleId.name
          : roles.find((r) => r._id === u.roleId)?.name ?? '';
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        roleName.toLowerCase().includes(q)
      );
    });
  }, [users, search, statusFilter, roles]);

  const activeCount = useMemo(() => users.filter((u) => u.isActive).length, [users]);
  const biometricCount = useMemo(() => users.filter((u) => Boolean(u.fingerprintKey)).length, [users]);

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<CreateUserForm>({
    resolver: zodResolver(createUserSchema),
  });

  const createMutation = useMutation({
    mutationFn: (d: CreateUserForm) => usersService.create(d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      toast.success('User created successfully');
      setShowCreate(false);
      reset();
    },
    onError: (err: unknown) => toast.error(getApiErrorMessage(err, 'Failed to create user')),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      usersService.updateStatus(id, isActive),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['users'] });
      toast.success(`User ${vars.isActive ? 'activated' : 'deactivated'}`);
    },
    onError: () => toast.error('Failed to update user status'),
  });

  const fingerprintMutation = useMutation({
    mutationFn: () => usersService.updateFingerprint(fingerprintModal!._id, fingerprintKey),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      toast.success('Fingerprint registered successfully');
      setFingerprintModal(null);
      setFingerprintKey('');
    },
    onError: (err: unknown) => toast.error(getApiErrorMessage(err, 'Failed to register fingerprint')),
  });

  useEffect(() => {
    setTopBar({
      title: 'Users',
      subtitle: 'Manage staff accounts, roles, access status, and biometric credentials',
      actions: canCreate ? (
        <M3Button variant="filled" size="sm" onClick={() => setShowCreate(true)}>
          <UserPlus className="w-3.5 h-3.5" />
          <span>New User</span>
        </M3Button>
      ) : undefined,
    });
  }, [setTopBar, canCreate]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  return (
    <div className="space-y-4">
      {/* KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <M3MetricCard
          label="Total Staff"
          value={users.length}
          caption="Registered accounts"
          icon={Users}
          tone="neutral"
          onClick={() => setStatusFilter('all')}
        />
        <M3MetricCard
          label="Active Accounts"
          value={activeCount}
          caption={`${users.length - activeCount} inactive`}
          icon={UserCheck}
          tone="primary"
          onClick={() => setStatusFilter((prev) => (prev === 'active' ? 'all' : 'active'))}
        />
        <M3MetricCard
          label="Biometric Ready"
          value={biometricCount}
          caption="Fingerprint templates linked"
          icon={Fingerprint}
          tone="neutral"
        />
      </div>

      {/* Filter Toolbar */}
      <M3Card variant="outlined" className="p-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by staff name, email, or role..."
              className="w-full h-10 pl-10 pr-9 rounded-full bg-surface-container border border-outline-variant/60 text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-on-surface-variant hover:bg-surface-container-high cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <M3Chip selected={statusFilter === 'all'} onClick={() => setStatusFilter('all')}>
              All ({users.length})
            </M3Chip>
            <M3Chip selected={statusFilter === 'active'} onClick={() => setStatusFilter('active')}>
              Active ({activeCount})
            </M3Chip>
            <M3Chip selected={statusFilter === 'inactive'} onClick={() => setStatusFilter('inactive')}>
              Inactive ({users.length - activeCount})
            </M3Chip>
          </div>
        </div>
      </M3Card>

      {/* Users Table & Mobile Cards */}
      <M3Card variant="elevated" className="overflow-hidden">
        {isLoading ? (
          <div className="p-4 space-y-2.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-14 rounded-xl bg-surface-container animate-pulse" />
            ))}
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-6">
            <EmptyState
              type="default"
              title="No users found"
              description="Adjust your search query or create a new staff account."
            />
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-outline-variant/60 bg-surface-container-low/80 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    <th className="py-3 px-4">Staff Member</th>
                    <th className="py-3 px-3">Email</th>
                    <th className="py-3 px-3">Role</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Biometric</th>
                    <th className="py-3 px-3">Created</th>
                    {canManage && <th className="py-3 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/45 text-xs">
                  {filteredUsers.map((u) => (
                    <tr key={u._id} className="hover:bg-surface-container-low/70 transition-colors">
                      <td className="py-3 px-4 max-w-[210px]">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-xs shrink-0">
                            {u.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="font-semibold text-on-surface text-sm min-w-0">
                            <TruncatedText text={u.name} maxWidth="150px" modalTitle="Staff Member Name" />
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-on-surface-variant max-w-[200px]">
                        <TruncatedText text={u.email} maxWidth="185px" modalTitle="Email Address" />
                      </td>

                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-semibold">
                          <Shield className="w-3 h-3 shrink-0" />
                          <span>{getRoleName(u)}</span>
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            u.isActive
                              ? 'bg-tertiary-container text-on-tertiary-container'
                              : 'bg-error-container text-on-error-container'
                          }`}
                        >
                          {u.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            u.fingerprintKey
                              ? 'bg-tertiary-container text-on-tertiary-container'
                              : 'bg-surface-container text-on-surface-variant'
                          }`}
                        >
                          {u.fingerprintKey ? 'Registered' : 'Not Set'}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-on-surface-variant whitespace-nowrap">
                        {format(new Date(u.createdAt), 'dd MMM yyyy')}
                      </td>

                      {canManage && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <M3Button
                              variant={u.isActive ? 'outlined' : 'tonal'}
                              size="sm"
                              disabled={statusMutation.isPending}
                              onClick={() =>
                                statusMutation.mutate({ id: u._id, isActive: !u.isActive })
                              }
                            >
                              {u.isActive ? <X className="w-3 h-3" /> : <Check className="w-3 h-3" />}
                              <span>{u.isActive ? 'Deactivate' : 'Activate'}</span>
                            </M3Button>
                            <M3Button
                              variant="tonal"
                              size="sm"
                              onClick={() => {
                                setFingerprintModal(u);
                                setFingerprintKey('');
                              }}
                            >
                              <Fingerprint className="w-3.5 h-3.5" />
                              <span>Biometric</span>
                            </M3Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-outline-variant/50">
              {filteredUsers.map((u) => (
                <div key={u._id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-sm shrink-0">
                        {u.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-on-surface truncate">{u.name}</div>
                        <div className="text-xs text-on-surface-variant truncate">{u.email}</div>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        u.isActive
                          ? 'bg-tertiary-container text-on-tertiary-container'
                          : 'bg-error-container text-on-error-container'
                      }`}
                    >
                      {u.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  <div className="flex items-center flex-wrap gap-1.5 text-[11px]">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-semibold">
                      <Shield className="w-3 h-3" />
                      {getRoleName(u)}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-medium">
                      <Fingerprint className="w-3 h-3" />
                      {u.fingerprintKey ? 'Registered' : 'Not Set'}
                    </span>
                    <span className="text-on-surface-variant ml-auto">
                      {format(new Date(u.createdAt), 'dd MMM yyyy')}
                    </span>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-2 pt-1">
                      <M3Button
                        variant={u.isActive ? 'outlined' : 'tonal'}
                        size="sm"
                        fullWidth
                        disabled={statusMutation.isPending}
                        onClick={() => statusMutation.mutate({ id: u._id, isActive: !u.isActive })}
                      >
                        {u.isActive ? <X className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                        <span>{u.isActive ? 'Deactivate' : 'Activate'}</span>
                      </M3Button>
                      <M3Button
                        variant="tonal"
                        size="sm"
                        fullWidth
                        onClick={() => {
                          setFingerprintModal(u);
                          setFingerprintKey('');
                        }}
                      >
                        <Fingerprint className="w-3.5 h-3.5" />
                        <span>Fingerprint</span>
                      </M3Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </M3Card>

      {/* Create New User Sheet */}
      <M3BottomSheet
        open={showCreate}
        onClose={() => {
          setShowCreate(false);
          reset();
        }}
        title="Create New User"
        subtitle="Provision a new staff account and assign an access role"
      >
        <form onSubmit={handleSubmit((d) => createMutation.mutate(d))} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Full Name *
            </label>
            <input
              {...register('name')}
              placeholder="e.g. Ramesh Kumar"
              className={`w-full h-10 px-3.5 rounded-xl bg-surface-container border text-sm text-on-surface focus:outline-none focus:border-primary ${
                errors.name ? 'border-error' : 'border-outline-variant'
              }`}
            />
            {errors.name && <p className="text-xs text-error mt-1">{errors.name.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Email *
            </label>
            <input
              {...register('email')}
              type="email"
              placeholder="staff@institute.com"
              className={`w-full h-10 px-3.5 rounded-xl bg-surface-container border text-sm text-on-surface focus:outline-none focus:border-primary ${
                errors.email ? 'border-error' : 'border-outline-variant'
              }`}
            />
            {errors.email && <p className="text-xs text-error mt-1">{errors.email.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Password *
            </label>
            <input
              {...register('password')}
              type="password"
              placeholder="Min 6 characters"
              className={`w-full h-10 px-3.5 rounded-xl bg-surface-container border text-sm text-on-surface focus:outline-none focus:border-primary ${
                errors.password ? 'border-error' : 'border-outline-variant'
              }`}
            />
            {errors.password && <p className="text-xs text-error mt-1">{errors.password.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Role *
            </label>
            <select
              {...register('roleId')}
              className={`w-full h-10 px-3 rounded-xl bg-surface-container border text-sm text-on-surface focus:outline-none focus:border-primary ${
                errors.roleId ? 'border-error' : 'border-outline-variant'
              }`}
            >
              <option value="">— Select role —</option>
              {roles
                .filter((r) => canManage || !['ADMIN', 'SUPER_ADMIN'].includes(r.name))
                .map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.name} — {r.description}
                  </option>
                ))}
            </select>
            {errors.roleId && <p className="text-xs text-error mt-1">{errors.roleId.message}</p>}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <M3Button
              variant="text"
              type="button"
              onClick={() => {
                setShowCreate(false);
                reset();
              }}
            >
              Cancel
            </M3Button>
            <M3Button variant="filled" type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating...' : 'Create User'}
            </M3Button>
          </div>
        </form>
      </M3BottomSheet>

      {/* Fingerprint Registration Sheet */}
      <M3BottomSheet
        open={Boolean(fingerprintModal)}
        onClose={() => setFingerprintModal(null)}
        title="Register Fingerprint"
        subtitle={fingerprintModal ? `Staff account: ${fingerprintModal.name}` : undefined}
      >
        {fingerprintModal && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-primary-container/40 text-on-surface text-xs">
              <div className="w-9 h-9 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
                <Fingerprint className="w-5 h-5" />
              </div>
              <p className="leading-relaxed text-on-surface-variant">
                Scan the user&apos;s fingerprint using the Mantra MFS100 scanner and paste the generated
                base64 template key below.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Fingerprint Template Key *
              </label>
              <textarea
                rows={4}
                value={fingerprintKey}
                onChange={(e) => setFingerprintKey(e.target.value)}
                placeholder="Paste base64 fingerprint template string..."
                className="w-full p-3 rounded-xl bg-surface-container border border-outline-variant font-mono text-xs text-on-surface focus:outline-none focus:border-primary resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <M3Button variant="text" onClick={() => setFingerprintModal(null)}>
                Cancel
              </M3Button>
              <M3Button
                variant="filled"
                disabled={fingerprintKey.length < 10 || fingerprintMutation.isPending}
                onClick={() => fingerprintMutation.mutate()}
              >
                <Fingerprint className="w-4 h-4" />
                <span>{fingerprintMutation.isPending ? 'Registering...' : 'Save Template'}</span>
              </M3Button>
            </div>
          </div>
        )}
      </M3BottomSheet>
    </div>
  );
}
