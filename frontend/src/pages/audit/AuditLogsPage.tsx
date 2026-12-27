import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Filter,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { M3Button, M3Card } from '../../components/m3/M3Components';
import { TruncatedText } from '../../components/ui/TruncatedText';
import { useTopBarStore } from '../../store/topBarStore';
import { usePermission } from '../../hooks/usePermission';
import { usersService } from '../../api/services/users.service';
import apiClient from '../../api/client';
import type { ApiResponse, AuditLog, User } from '../../types';

const AUDIT_ACTIONS = [
  'USER_LOGIN',
  'USER_LOGOUT',
  'USER_CREATED',
  'USER_ACTIVATED',
  'USER_DEACTIVATED',
  'PAYMENT_CREATED',
  'PAYMENT_CANCELLED',
  'CONCESSION_APPLIED',
  'ENROLLMENT_CREATED',
  'ENROLLMENT_STATUS_CHANGED',
  'STUDENT_CREATED',
  'STUDENT_UPDATED',
  'CLASS_CREATED',
  'CLASS_UPDATED',
  'RECEIPT_PRINTED',
  'RECEIPT_REPRINT_AUTHORIZED',
  'ROLE_CREATED',
  'PERMISSION_GRANTED',
  'PERMISSION_REVOKED',
  'REPORT_GENERATED',
  'ADJUSTMENT_APPLIED',
  'ADMIN_SETUP',
  'FINGERPRINT_REGISTERED',
  'SETTING_UPDATED',
] as const;

const ENTITY_TYPES = [
  'USER',
  'PAYMENT',
  'ENROLLMENT',
  'STUDENT',
  'CLASS',
  'RECEIPT',
  'ROLE',
  'PERMISSION',
  'REPORT',
  'SETTING',
] as const;

type PopulatedActor = {
  _id?: string;
  name?: string;
  email?: string;
};

type PopulatedAuditLog = Omit<AuditLog, 'actorId'> & {
  actorId?: PopulatedActor | string | null;
};

interface AuditLogsPayload {
  logs: PopulatedAuditLog[];
  total: number;
}

function getActionBadgeTone(action: string): string {
  if (
    action.includes('CANCELLED') ||
    action.includes('REVOKED') ||
    action.includes('DEACTIVATED') ||
    action.includes('FAILED')
  ) {
    return 'bg-error-container text-on-error-container';
  }
  if (
    action.includes('CREATED') ||
    action.includes('GRANTED') ||
    action.includes('ACTIVATED') ||
    action.includes('LOGIN')
  ) {
    return 'bg-tertiary-container text-on-tertiary-container';
  }
  return 'bg-primary-container text-on-primary-container';
}

function resolveActor(actor: PopulatedAuditLog['actorId']): { name: string; email: string } {
  if (!actor) return { name: 'System / Auto', email: 'N/A' };
  if (typeof actor === 'string') return { name: actor, email: 'N/A' };
  return {
    name: actor.name || 'System / Auto',
    email: actor.email || 'N/A',
  };
}

export function AuditLogsPage() {
  const canViewAudit = usePermission('VIEW_AUDIT_LOG');
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const [page, setPage] = useState(1);
  const limit = 25;
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [actorId, setActorId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const { data: usersRes } = useQuery({
    queryKey: ['users'],
    queryFn: () => usersService.list(),
    enabled: canViewAudit,
  });
  const users: User[] = usersRes?.data?.data ?? [];

  const queryParams = {
    page,
    limit,
    action: action || undefined,
    entityType: entityType || undefined,
    actorId: actorId || undefined,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
  };

  const { data: logsRes, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['audit-logs', queryParams],
    queryFn: () => apiClient.get<ApiResponse<AuditLogsPayload>>('/audit-logs', { params: queryParams }),
    enabled: canViewAudit,
    placeholderData: keepPreviousData,
  });

  const logs = logsRes?.data?.data?.logs ?? [];
  const total = logsRes?.data?.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const activeFilterCount = [action, entityType, actorId, startDate, endDate].filter(Boolean).length;

  const resetFilters = () => {
    setAction('');
    setEntityType('');
    setActorId('');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  useEffect(() => {
    setTopBar({
      title: 'Audit Logs',
      subtitle: 'Live security trail of critical system actions, permission updates, and logins',
      actions: canViewAudit ? (
        <M3Button variant="outlined" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </M3Button>
      ) : undefined,
    });
  }, [setTopBar, canViewAudit, refetch, isFetching]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  if (!canViewAudit) {
    return (
      <M3Card variant="outlined" className="p-8 text-center text-sm text-on-surface-variant">
        You do not have permission to view security audit logs.
      </M3Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Multi-Facet Filter Toolbar */}
      <M3Card variant="outlined" className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-sm font-bold text-on-surface">
            <Filter className="w-4 h-4 text-primary" />
            <span>Filter Logs</span>
            {activeFilterCount > 0 && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-primary-container text-on-primary-container text-[11px] font-bold">
                {activeFilterCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              className="sm:hidden inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-surface-container border border-outline-variant text-xs font-semibold text-on-surface cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{mobileFiltersOpen ? 'Hide' : 'Filters'}</span>
            </button>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-semibold text-error hover:underline cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </div>

        <div
          className={`${
            mobileFiltersOpen ? 'grid' : 'hidden sm:grid'
          } grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-outline-variant/45`}
        >
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
              Actor / User
            </label>
            <select
              value={actorId}
              onChange={(e) => {
                setActorId(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 px-2.5 rounded-xl bg-surface-container border border-outline-variant/70 text-xs font-medium text-on-surface focus:outline-none focus:border-primary"
            >
              <option value="">All Users</option>
              {users.map((u) => (
                <option key={u._id} value={u._id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
              Action Type
            </label>
            <select
              value={action}
              onChange={(e) => {
                setAction(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 px-2.5 rounded-xl bg-surface-container border border-outline-variant/70 text-xs font-medium text-on-surface focus:outline-none focus:border-primary"
            >
              <option value="">All Actions</option>
              {AUDIT_ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {a.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
              Entity Type
            </label>
            <select
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 px-2.5 rounded-xl bg-surface-container border border-outline-variant/70 text-xs font-medium text-on-surface focus:outline-none focus:border-primary"
            >
              <option value="">All Entities</option>
              {ENTITY_TYPES.map((ent) => (
                <option key={ent} value={ent}>
                  {ent}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
              From Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 px-2.5 rounded-xl bg-surface-container border border-outline-variant/70 text-xs text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
              To Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 px-2.5 rounded-xl bg-surface-container border border-outline-variant/70 text-xs text-on-surface focus:outline-none focus:border-primary"
            />
          </div>
        </div>
      </M3Card>

      {/* Activity Records */}
      <M3Card variant="elevated" className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-outline-variant/50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-on-surface">
            <ClipboardList className="w-4 h-4 text-primary" />
            <span>Activity Records</span>
          </div>
          <span className="text-xs text-on-surface-variant tabular-nums">
            <strong className="text-on-surface">{total.toLocaleString('en-IN')}</strong> entries found
          </span>
        </div>

        {isLoading ? (
          <div className="p-4 space-y-2.5">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-12 rounded-xl bg-surface-container animate-pulse" />
            ))}
          </div>
        ) : logs.length === 0 ? (
          <div className="p-10 text-center text-sm text-on-surface-variant">
            No audit logs found matching criteria.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto max-h-[calc(100vh-340px)] overflow-y-auto">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 z-10 bg-surface-container-low">
                  <tr className="border-b border-outline-variant/60 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-3">Action</th>
                    <th className="py-3 px-3">Actor / User</th>
                    <th className="py-3 px-3">Entity</th>
                    <th className="py-3 px-4">IP Address</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/45 text-xs">
                  {logs.map((log) => {
                    const actor = resolveActor(log.actorId);
                    return (
                      <tr key={log._id} className="hover:bg-surface-container-low/70 transition-colors">
                        <td className="py-3 px-4 text-on-surface-variant whitespace-nowrap tabular-nums">
                          {format(new Date(log.timestamp), 'dd MMM yyyy · HH:mm:ss')}
                        </td>

                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${getActionBadgeTone(
                              log.action
                            )}`}
                          >
                            {log.action}
                          </span>
                        </td>

                        <td className="py-3 px-3 max-w-[190px]">
                          <div className="font-semibold text-on-surface">
                            <TruncatedText text={actor.name} maxWidth="150px" modalTitle="Actor Name" />
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            <TruncatedText text={actor.email} maxWidth="165px" modalTitle="Actor Email" />
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-semibold text-on-surface">{log.entityType}</div>
                          {log.entityId && (
                            <code className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-surface-container text-[10px] font-mono text-on-surface-variant">
                              <TruncatedText text={log.entityId} maxWidth="110px" modalTitle="Entity ID" />
                            </code>
                          )}
                        </td>

                        <td className="py-3 px-4 font-mono text-[11px] text-on-surface-variant whitespace-nowrap">
                          {log.ipAddress || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-outline-variant/50">
              {logs.map((log) => {
                const actor = resolveActor(log.actorId);
                return (
                  <div key={log._id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${getActionBadgeTone(
                          log.action
                        )}`}
                      >
                        {log.action}
                      </span>
                      <span className="text-[11px] text-on-surface-variant tabular-nums">
                        {format(new Date(log.timestamp), 'dd MMM · HH:mm')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-on-surface truncate">{actor.name}</div>
                        <div className="text-[11px] text-on-surface-variant truncate">{actor.email}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-semibold text-on-surface">{log.entityType}</div>
                        <div className="text-[10px] font-mono text-on-surface-variant">
                          {log.ipAddress || '—'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* M3 Pagination Footer */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-outline-variant/50 bg-surface-container-low/50 flex items-center justify-between gap-2">
            <M3Button
              variant="outlined"
              size="sm"
              disabled={page === 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </M3Button>

            <span className="text-xs font-semibold text-on-surface-variant tabular-nums">
              Page {page} of {totalPages}
            </span>

            <M3Button
              variant="outlined"
              size="sm"
              disabled={page === totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </M3Button>
          </div>
        )}
      </M3Card>
    </div>
  );
}
