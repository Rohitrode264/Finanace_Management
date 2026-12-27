import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Check, Lock, Plus, Search, Shield, ShieldCheck, X } from 'lucide-react';
import { M3BottomSheet, M3Button, M3Card } from '../../components/m3/M3Components';
import { EmptyState } from '../../components/ui/EmptyState';
import { useTopBarStore } from '../../store/topBarStore';
import { rbacService } from '../../api/services/rbac.service';
import type { Permission, Role } from '../../types';

function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err) {
    const resp = (err as { response?: { data?: { error?: string; message?: string } } }).response;
    if (resp?.data?.error) return resp.data.error;
    if (resp?.data?.message) return resp.data.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function RBACPage() {
  const qc = useQueryClient();
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [addingRole, setAddingRole] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [permSearch, setPermSearch] = useState('');

  const { data: rolesRes, isLoading: rLoading } = useQuery({
    queryKey: ['roles'],
    queryFn: () => rbacService.listRoles(),
  });

  const { data: permsRes } = useQuery({
    queryKey: ['permissions'],
    queryFn: () => rbacService.listPermissions(),
  });

  const { data: rolePermsRes, refetch: refetchRolePerms } = useQuery({
    queryKey: ['role-permissions', selectedRole?._id],
    queryFn: () => rbacService.getRolePermissions(selectedRole!._id),
    enabled: Boolean(selectedRole),
  });

  const roles: Role[] = rolesRes?.data?.data ?? [];
  const permissions: Permission[] = useMemo(() => permsRes?.data?.data ?? [], [permsRes?.data?.data]);
  const activeRolePerms: string[] = useMemo(
    () => (rolePermsRes?.data?.data ?? []).map((p) => p._id),
    [rolePermsRes?.data?.data]
  );

  const groupedPermissions = useMemo(() => {
    const query = permSearch.trim().toLowerCase();
    const groups = Array.from(new Set(permissions.map((p) => p.resource))).sort();
    return groups
      .map((group) => {
        const items = permissions.filter((p) => {
          if (p.resource !== group) return false;
          if (!query) return true;
          return (
            p.action.toLowerCase().includes(query) ||
            p.resource.toLowerCase().includes(query) ||
            (p.description || '').toLowerCase().includes(query)
          );
        });
        return { group, items };
      })
      .filter((g) => g.items.length > 0);
  }, [permissions, permSearch]);

  const updatePermMutation = useMutation({
    mutationFn: (permId: string) => {
      const isAssigned = activeRolePerms.includes(permId);
      if (isAssigned) {
        return rbacService.revokePermission(selectedRole!._id, permId);
      }
      return rbacService.grantPermission(selectedRole!._id, permId);
    },
    onSuccess: (res, permId) => {
      if (res !== null) {
        const wasAssigned = activeRolePerms.includes(permId);
        refetchRolePerms();
        toast.success(wasAssigned ? 'Permission revoked' : 'Permission granted');
      }
    },
    onError: () => toast.error('Failed to update permission'),
  });

  const createRoleMutation = useMutation({
    mutationFn: () =>
      rbacService.createRole({
        name: newRoleName.trim(),
        description: newRoleDesc.trim() || 'Staff role',
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['roles'] });
      setAddingRole(false);
      setNewRoleName('');
      setNewRoleDesc('');
      if (res.data?.data) setSelectedRole(res.data.data);
      toast.success('Role created');
    },
    onError: (err: unknown) => toast.error(getApiErrorMessage(err, 'Role creation failed')),
  });

  useEffect(() => {
    setTopBar({
      title: 'Roles & Permissions',
      subtitle: 'Configure system permissions and role boundaries for staff members',
      actions: (
        <M3Button variant="filled" size="sm" onClick={() => setAddingRole(true)}>
          <Plus className="w-3.5 h-3.5" />
          <span>New Role</span>
        </M3Button>
      ),
    });
  }, [setTopBar]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Master Rail: Roles */}
        <div className="lg:col-span-4">
          <M3Card variant="elevated" className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-on-surface flex items-center gap-2">
                <Shield className="w-4 h-4 text-primary" />
                <span>System &amp; Custom Roles</span>
              </h3>
              <span className="text-xs font-semibold text-on-surface-variant">{roles.length}</span>
            </div>

            {rLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-14 rounded-2xl bg-surface-container animate-pulse" />
                ))}
              </div>
            ) : roles.length === 0 ? (
              <div className="p-6 text-center text-xs text-on-surface-variant">
                No roles configured yet.
              </div>
            ) : (
              <div className="space-y-1.5">
                {roles.map((r) => {
                  const isSelected = selectedRole?._id === r._id;
                  return (
                    <button
                      key={r._id}
                      type="button"
                      onClick={() => setSelectedRole(r)}
                      className={`w-full px-3.5 py-3 rounded-2xl border text-left flex items-center justify-between gap-2.5 transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-primary-container/45 border-primary/45 ring-1 ring-primary/20'
                          : 'bg-surface-container-low/65 border-outline-variant/50 hover:bg-surface-container'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-semibold truncate ${
                            isSelected ? 'text-primary' : 'text-on-surface'
                          }`}
                        >
                          {r.name}
                        </div>
                        {r.description && (
                          <div className="text-[11px] text-on-surface-variant truncate mt-0.5">
                            {r.description}
                          </div>
                        )}
                      </div>
                      {r.isSystemRole && (
                        <span
                          title="System Protected Role"
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant text-[10px] font-semibold shrink-0"
                        >
                          <Lock className="w-3 h-3" />
                          <span className="hidden sm:inline">System</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </M3Card>
        </div>

        {/* Right Detail Workspace: Permissions Matrix */}
        <div className="lg:col-span-8 min-w-0">
          <M3Card variant="elevated" className="p-5 min-h-[420px]">
            {!selectedRole ? (
              <div className="py-12">
                <EmptyState
                  type="default"
                  title="Select a role to configure"
                  description="Choose any role on the left to inspect or toggle its granular system permissions."
                />
              </div>
            ) : (
              <div className="space-y-4">
                {/* Matrix Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-outline-variant/50">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <ShieldCheck className="w-5 h-5 text-primary" />
                      <h3 className="text-base font-bold text-on-surface">
                        Permissions for {selectedRole.name}
                      </h3>
                      {selectedRole.isSystemRole && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-container text-on-primary-container text-[11px] font-semibold">
                          <Lock className="w-3 h-3" />
                          System Protected
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-on-surface-variant mt-1">
                      {activeRolePerms.length} of {permissions.length} permissions enabled
                      {selectedRole.isSystemRole ? ' · Locked for safety' : ' · Toggle switches to update'}
                    </p>
                  </div>

                  {/* Quick Permission Filter */}
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      value={permSearch}
                      onChange={(e) => setPermSearch(e.target.value)}
                      placeholder="Filter permissions..."
                      className="w-full h-9 pl-8 pr-8 rounded-full bg-surface-container border border-outline-variant/60 text-xs text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary"
                    />
                    {permSearch && (
                      <button
                        type="button"
                        onClick={() => setPermSearch('')}
                        aria-label="Clear filter"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-on-surface-variant hover:bg-surface-container-high cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Permission Resource Groups */}
                {groupedPermissions.length === 0 ? (
                  <div className="p-8 text-center text-xs text-on-surface-variant">
                    No permissions matched &ldquo;{permSearch}&rdquo;.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {groupedPermissions.map(({ group, items }) => {
                      const grantedInGroup = items.filter((p) => activeRolePerms.includes(p._id)).length;
                      return (
                        <div
                          key={group}
                          className="rounded-2xl bg-surface-container-low/65 border border-outline-variant/60 p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                              {group.replace(/_/g, ' ')} Management
                            </h4>
                            <span className="text-[11px] font-semibold text-primary tabular-nums">
                              {grantedInGroup}/{items.length}
                            </span>
                          </div>

                          <div className="space-y-1.5">
                            {items.map((p) => {
                              const isAssigned = activeRolePerms.includes(p._id);
                              const locked = selectedRole.isSystemRole || updatePermMutation.isPending;
                              return (
                                <button
                                  key={p._id}
                                  type="button"
                                  role="switch"
                                  aria-checked={isAssigned}
                                  disabled={locked}
                                  onClick={() => !locked && updatePermMutation.mutate(p._id)}
                                  className={`w-full px-3 py-2 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                                    isAssigned
                                      ? 'bg-surface-container-lowest border-primary/30'
                                      : 'bg-surface-container-lowest/55 border-outline-variant/45'
                                  } ${locked ? 'cursor-default opacity-80' : 'hover:bg-surface-container-lowest cursor-pointer'}`}
                                >
                                  <span
                                    className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                                      isAssigned
                                        ? 'bg-primary text-on-primary'
                                        : 'border-2 border-outline-variant bg-transparent'
                                    }`}
                                  >
                                    {isAssigned && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                                  </span>

                                  <div className="min-w-0 flex-1">
                                    <div className="text-xs font-semibold text-on-surface truncate">
                                      {p.action.replace(/_/g, ' ')}
                                    </div>
                                    {p.description && (
                                      <div className="text-[10px] text-on-surface-variant truncate">
                                        {p.description}
                                      </div>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </M3Card>
        </div>
      </div>

      {/* Create New Role Bottom Sheet */}
      <M3BottomSheet
        open={addingRole}
        onClose={() => {
          setAddingRole(false);
          setNewRoleName('');
          setNewRoleDesc('');
        }}
        title="Create Custom Role"
        subtitle="Define a staff role to customize its permission matrix"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Role Name *
            </label>
            <input
              autoFocus
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newRoleName.trim()) createRoleMutation.mutate();
              }}
              placeholder="e.g. FEE_COLLECTOR, ACCOUNTANT"
              className="w-full h-10 px-3.5 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Description (optional)
            </label>
            <input
              value={newRoleDesc}
              onChange={(e) => setNewRoleDesc(e.target.value)}
              placeholder="Staff role"
              className="w-full h-10 px-3.5 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <M3Button
              variant="text"
              onClick={() => {
                setAddingRole(false);
                setNewRoleName('');
                setNewRoleDesc('');
              }}
            >
              Cancel
            </M3Button>
            <M3Button
              variant="filled"
              disabled={!newRoleName.trim() || createRoleMutation.isPending}
              onClick={() => createRoleMutation.mutate()}
            >
              {createRoleMutation.isPending ? 'Creating...' : 'Create Role'}
            </M3Button>
          </div>
        </div>
      </M3BottomSheet>
    </div>
  );
}
