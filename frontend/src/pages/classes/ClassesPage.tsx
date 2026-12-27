import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileCheck2,
  Plus,
  RotateCcw,
  School,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { M3Button, M3Card, M3Chip } from '../../components/m3/M3Components';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { EmptyState } from '../../components/ui/EmptyState';
import { TruncatedText } from '../../components/ui/TruncatedText';
import {
  EditExpirationModal,
  ProgramAccountStatusBadge,
  SettleRemainingModal,
} from '../../components/classes/ProgramAccountModals';
import { useTopBarStore } from '../../store/topBarStore';
import { usePermission } from '../../hooks/usePermission';
import { classesService } from '../../api/services/classes.service';
import { formatCurrency } from '../../utils/currency';
import { formatProgramDate } from '../../utils/programDates';
import type { AcademicClass, Board, ClassTemplate } from '../../types';

type Tab = 'classes' | 'create-template' | 'create-class';
type AccountFilter = 'all' | 'in-accounts' | 'pending-clearance' | 'closed';

const CURRENT_YEAR = `${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(-2)}`;

const templateSchema = z.object({
  grade: z.string().min(1, 'Grade required').max(10),
  stream: z.string().max(20).optional(),
  board: z.enum(['CBSE', 'ICSE', 'STATE', 'IB', 'OTHER', ''] as const).optional().or(z.literal('')),
});
type TemplateForm = z.infer<typeof templateSchema>;

const installmentItemSchema = z.object({
  installmentNo: z.number().int().positive(),
  dueDate: z.string().min(1, 'Due date required'),
  amount: z.number().positive('Amount must be positive'),
});
const classSchema = z.object({
  templateId: z.string().min(24, 'Select a class template'),
  academicYear: z.string().regex(/^\d{4}-\d{2,4}$/, 'Format: YYYY-YY or YYYY-YYYY'),
  section: z.string().min(1).max(5),
  totalFee: z.number().positive('Fee must be positive'),
  expiresAt: z.string().min(1, 'Program expiration date is required'),
  installmentPlan: z.array(installmentItemSchema).min(1, 'At least one installment required'),
});
type ClassForm = z.infer<typeof classSchema>;

function formatTemplateLabel(c: AcademicClass): string {
  const tmpl = typeof c.templateId === 'object' ? (c.templateId as ClassTemplate) : null;
  return tmpl
    ? `Class ${tmpl.grade}${tmpl.stream ? ` – ${tmpl.stream}` : ''}${tmpl.board ? ` (${tmpl.board})` : ''}`
    : c._id;
}

export function ClassesPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const [tab, setTab] = useState<Tab>('classes');
  const [academicYear, setAcademicYear] = useState(CURRENT_YEAR);
  const [accountFilter, setAccountFilter] = useState<AccountFilter>('all');
  const [deletingClassId, setDeletingClassId] = useState<string | null>(null);
  const [editingExpiryClass, setEditingExpiryClass] = useState<AcademicClass | null>(null);
  const [settlingClassId, setSettlingClassId] = useState<string | null>(null);
  const [reopeningClassId, setReopeningClassId] = useState<string | null>(null);

  const canCreate = usePermission('CREATE_CLASS');
  const canUpdate = usePermission('UPDATE_CLASS');
  const canDelete = usePermission('DELETE_CLASS');

  const { data: classesRes, isLoading: cLoading } = useQuery({
    queryKey: ['academic-classes', academicYear],
    queryFn: () => classesService.listClasses(academicYear),
    enabled: tab === 'classes',
  });

  const { data: templatesRes } = useQuery({
    queryKey: ['class-templates'],
    queryFn: () => classesService.listTemplates(),
    enabled: tab === 'create-class',
  });

  const { data: sessionsRes } = useQuery({
    queryKey: ['class-sessions'],
    queryFn: () => classesService.listSessions(),
  });

  const classes: AcademicClass[] = useMemo(
    () => (classesRes?.data?.data as AcademicClass[] | undefined) ?? [],
    [classesRes?.data?.data]
  );
  const templates: ClassTemplate[] = (templatesRes?.data?.data as ClassTemplate[] | undefined) ?? [];
  const sessions: string[] = useMemo(
    () => (sessionsRes?.data?.data as string[] | undefined) ?? [],
    [sessionsRes?.data?.data]
  );

  const sessionOptions = useMemo(
    () => Array.from(new Set([CURRENT_YEAR, ...sessions])).sort((a, b) => b.localeCompare(a)),
    [sessions]
  );

  const accountCounts = useMemo(() => {
    let inAccounts = 0;
    let pendingClearance = 0;
    let closed = 0;
    for (const c of classes) {
      const s = c.accountSummary;
      if (!s || s.includedInAccounts) inAccounts += 1;
      if (s?.status === 'EXPIRED_PENDING_CLEARANCE') pendingClearance += 1;
      if (s && !s.includedInAccounts) closed += 1;
    }
    return { all: classes.length, inAccounts, pendingClearance, closed };
  }, [classes]);

  const filteredClasses = useMemo(() => {
    if (accountFilter === 'all') return classes;
    return classes.filter((c) => {
      const s = c.accountSummary;
      if (accountFilter === 'in-accounts') return !s || s.includedInAccounts;
      if (accountFilter === 'pending-clearance') return s?.status === 'EXPIRED_PENDING_CLEARANCE';
      if (accountFilter === 'closed') return Boolean(s && !s.includedInAccounts);
      return true;
    });
  }, [classes, accountFilter]);

  useEffect(() => {
    setTopBar({
      title: 'Programs & Fees',
      subtitle: 'Manage class templates, expiration dates, fee structures, and account closures',
      actions:
        tab === 'classes' ? (
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-2 h-9 px-3.5 rounded-full border border-outline-variant bg-surface-container-lowest text-xs font-medium text-on-surface cursor-pointer hover:bg-surface-container transition-colors">
              <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
              <select
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="bg-transparent text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="ALL">All Years</option>
                {sessionOptions.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </label>

            {canCreate && (
              <M3Button variant="filled" size="sm" onClick={() => setTab('create-class')}>
                <Plus className="w-4 h-4" />
                <span>Create Class</span>
              </M3Button>
            )}
          </div>
        ) : undefined,
    });
  }, [setTopBar, tab, academicYear, sessionOptions, canCreate]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  const {
    register: regTemplate,
    handleSubmit: hsTemplate,
    formState: { errors: tErrors },
    reset: resetTemplate,
  } = useForm<TemplateForm>({
    resolver: zodResolver(templateSchema),
    defaultValues: { board: 'CBSE' },
  });

  const {
    register: regClass,
    handleSubmit: hsClass,
    formState: { errors: cErrors },
    reset: resetClass,
    watch: watchClass,
    control,
  } = useForm<ClassForm>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(classSchema) as any,
    defaultValues: {
      academicYear: CURRENT_YEAR,
      installmentPlan: [{ installmentNo: 1, dueDate: '', amount: 0 }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'installmentPlan' });

  const watchedTotalFee = watchClass('totalFee') || 0;
  const watchedInstallments = watchClass('installmentPlan') || [];
  const installmentSum = watchedInstallments.reduce(
    (a: number, b: { amount?: number }) => a + (Number(b.amount) || 0),
    0
  );
  const feeMatches = watchedTotalFee > 0 && Math.abs(installmentSum - watchedTotalFee) < 0.01;

  const templateMutation = useMutation({
    mutationFn: (d: TemplateForm) =>
      classesService.createTemplate({
        grade: d.grade,
        stream: d.stream || null,
        board: (d.board || '') as Board,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['class-templates'] });
      toast.success('Class template created');
      resetTemplate();
      setTab('classes');
    },
    onError: (e: unknown) => {
      const msg =
        (e as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'Failed to create template';
      toast.error(msg);
    },
  });

  const classMutation = useMutation({
    mutationFn: (d: ClassForm) => {
      const sum = d.installmentPlan.reduce((a, b) => a + b.amount, 0);
      if (Math.abs(sum - d.totalFee) > 0.01) {
        throw new Error(
          `Installment amounts (${formatCurrency(sum)}) must sum to total fee (${formatCurrency(d.totalFee)})`
        );
      }
      return classesService.createClass({
        templateId: d.templateId,
        academicYear: d.academicYear,
        section: d.section,
        totalFee: d.totalFee,
        expiresAt: d.expiresAt,
        installmentPlan: d.installmentPlan.map((ip, idx) => ({
          installmentNo: idx + 1,
          dueDate: ip.dueDate,
          amount: ip.amount,
        })),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['academic-classes'] });
      qc.invalidateQueries({ queryKey: ['class-sessions'] });
      qc.invalidateQueries({ queryKey: ['eagle-eye'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Academic class created');
      resetClass();
      setTab('classes');
    },
    onError: (e: unknown) => {
      const msg =
        (e as { response?: { data?: { error?: string } }; message?: string })?.response?.data
          ?.error ??
        (e as { message?: string })?.message ??
        'Failed to create class';
      toast.error(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => classesService.deleteClass(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['academic-classes'] });
      qc.invalidateQueries({ queryKey: ['class-sessions'] });
      qc.invalidateQueries({ queryKey: ['eagle-eye'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success('Class deleted successfully');
      setDeletingClassId(null);
    },
    onError: (e: unknown) => {
      const msg =
        (e as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'Failed to delete class';
      toast.error(msg);
    },
  });

  const reopenMutation = useMutation({
    mutationFn: (id: string) => classesService.reopenAccounts(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['academic-classes'] });
      qc.invalidateQueries({ queryKey: ['eagle-eye'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['report-daily'] });
      toast.success('Program reopened in active accounts');
      setReopeningClassId(null);
    },
    onError: (e: unknown) => {
      const msg =
        (e as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'Failed to reopen program accounts';
      toast.error(msg);
    },
  });

  return (
    <div className="max-w-[1600px] mx-auto space-y-4">
      {/* ── M3 View Switcher Chips ── */}
      <div className="flex flex-wrap items-center gap-2">
        <M3Chip selected={tab === 'classes'} onClick={() => setTab('classes')}>
          <Calendar className="w-3.5 h-3.5" />
          <span>Academic Classes</span>
        </M3Chip>

        {canCreate && (
          <>
            <M3Chip selected={tab === 'create-template'} onClick={() => setTab('create-template')}>
              <School className="w-3.5 h-3.5" />
              <span>Create Template</span>
            </M3Chip>
            <M3Chip selected={tab === 'create-class'} onClick={() => setTab('create-class')}>
              <Plus className="w-3.5 h-3.5" />
              <span>Create Class</span>
            </M3Chip>
          </>
        )}
      </div>

      {/* ── Tab 1: Academic Classes ── */}
      {tab === 'classes' && (
        <div className="space-y-3">
          {/* Account Inclusion Filter Bar */}
          {!cLoading && classes.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <M3Chip selected={accountFilter === 'all'} onClick={() => setAccountFilter('all')}>
                  All Programs ({accountCounts.all})
                </M3Chip>
                <M3Chip
                  selected={accountFilter === 'in-accounts'}
                  onClick={() => setAccountFilter('in-accounts')}
                >
                  In Accounts ({accountCounts.inAccounts})
                </M3Chip>
                <M3Chip
                  selected={accountFilter === 'pending-clearance'}
                  onClick={() => setAccountFilter('pending-clearance')}
                >
                  Expired Pending Closure ({accountCounts.pendingClearance})
                </M3Chip>
                <M3Chip
                  selected={accountFilter === 'closed'}
                  onClick={() => setAccountFilter('closed')}
                >
                  Closed ({accountCounts.closed})
                </M3Chip>
              </div>
            </div>
          )}

          {/* Callout banner for expired classes still held in accounts */}
          {accountCounts.pendingClearance > 0 && (
            <div className="flex items-start gap-2.5 px-4 py-3 rounded-2xl bg-warning-container/75 border border-warning/25 text-xs text-on-warning-container">
              <Clock className="w-4 h-4 text-warning shrink-0 mt-0.5" />
              <span>
                <strong>{accountCounts.pendingClearance}</strong> expired program
                {accountCounts.pendingClearance !== 1 ? 's' : ''} still have unpaid balances with no settlement reason assigned and remain included in active accounts until fees clear or remaining students are settled.
              </span>
            </div>
          )}

          <M3Card variant="elevated" className="overflow-hidden">
            {cLoading ? (
              <div className="p-5 space-y-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-12 rounded-xl bg-surface-container animate-pulse" />
                ))}
              </div>
            ) : filteredClasses.length === 0 ? (
              <div className="p-8">
                <EmptyState
                  type="classes"
                  title={classes.length === 0 ? `No Classes for ${academicYear === 'ALL' ? 'Any Year' : academicYear}` : 'No Matching Programs'}
                  description={
                    classes.length === 0
                      ? 'No academic classes found for this academic year. Select another year or create a new class.'
                      : 'Try switching the account filter above to view all programs.'
                  }
                />
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-outline-variant/60 bg-surface-container-low/70 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                        <th className="py-3 pl-5 pr-3">Program / Template</th>
                        <th className="py-3 px-3">Year · Sec</th>
                        <th className="py-3 px-3 text-right">Program Fee</th>
                        <th className="py-3 px-3">Expiration Date</th>
                        <th className="py-3 px-3">Fees &amp; Accounts</th>
                        <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/50 text-sm">
                      {filteredClasses.map((c) => {
                        const label = formatTemplateLabel(c);
                        const summary = c.accountSummary;
                        const needsSettlement =
                          Boolean(summary?.isExpired && (summary?.unsettledStudents ?? 0) > 0);
                        const closedWithReason = summary?.status === 'EXPIRED_CLOSED_WITH_REASON';

                        return (
                          <tr
                            key={c._id}
                            onClick={() => navigate(`/classes/${c._id}/students`)}
                            className={`hover:bg-surface-container-low/70 transition-colors cursor-pointer group ${
                              needsSettlement ? 'bg-warning-container/25' : ''
                            }`}
                          >
                            <td className="py-3.5 pl-5 pr-3 font-semibold text-on-surface">
                              <TruncatedText
                                text={label}
                                maxWidth="240px"
                                modalTitle="Class Template Details"
                              />
                            </td>
                            <td className="py-3.5 px-3 text-xs text-on-surface-variant">
                              <span className="font-mono">{c.academicYear}</span>
                              <span className="mx-1.5">·</span>
                              <span className="inline-flex px-2 py-0.5 rounded-md bg-surface-container font-semibold text-on-surface">
                                Sec {c.section}
                              </span>
                            </td>
                            <td className="py-3.5 px-3 text-right">
                              <div className="font-bold text-on-surface tabular-nums">
                                {formatCurrency(c.totalFee)}
                              </div>
                              <div className="text-[11px] text-on-surface-variant">
                                {c.installmentPlan?.length ?? 0} inst.
                              </div>
                            </td>
                            <td className="py-3.5 px-3 text-xs">
                              <div
                                className={`font-semibold ${
                                  summary?.isExpired
                                    ? 'text-warning'
                                    : c.expiresAt
                                    ? 'text-on-surface'
                                    : 'text-on-surface-variant'
                                }`}
                              >
                                {c.expiresAt ? formatProgramDate(c.expiresAt) : 'Not set'}
                              </div>
                              {summary?.isExpired && (
                                <div className="text-[10.5px] text-warning font-medium">Expired</div>
                              )}
                            </td>
                            <td className="py-3.5 px-3 space-y-1">
                              <ProgramAccountStatusBadge summary={summary} />
                              {summary && (
                                <div className="text-[11px] text-on-surface-variant tabular-nums">
                                  {summary.paidStudents}/{summary.totalStudents} paid
                                  {summary.unpaidStudents > 0
                                    ? ` · ${summary.unpaidStudents} pending`
                                    : ' · All cleared'}
                                </div>
                              )}
                            </td>
                            <td
                              className="py-3.5 pl-3 pr-5 text-right"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1.5">
                                {canUpdate && needsSettlement && (
                                  <M3Button
                                    type="button"
                                    variant="tonal"
                                    size="sm"
                                    onClick={() => setSettlingClassId(c._id)}
                                  >
                                    <FileCheck2 className="w-3.5 h-3.5" />
                                    <span>Settle ({summary?.unsettledStudents})</span>
                                  </M3Button>
                                )}
                                {canUpdate && closedWithReason && (
                                  <>
                                    <M3Button
                                      type="button"
                                      variant="tonal"
                                      size="sm"
                                      onClick={() => setSettlingClassId(c._id)}
                                      title="View or update settlement reasons"
                                    >
                                      <FileCheck2 className="w-3.5 h-3.5" />
                                      <span>Reasons</span>
                                    </M3Button>
                                    <button
                                      type="button"
                                      onClick={() => setReopeningClassId(c._id)}
                                      title="Reopen program in active accounts"
                                      className="w-8 h-8 rounded-full hover:bg-surface-container text-on-surface-variant flex items-center justify-center transition-colors cursor-pointer"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                {canUpdate && (
                                  <button
                                    type="button"
                                    onClick={() => setEditingExpiryClass(c)}
                                    title="Edit expiration date"
                                    className="w-8 h-8 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <CalendarClock className="w-4 h-4" />
                                  </button>
                                )}
                                {canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => setDeletingClassId(c._id)}
                                    title="Delete Class"
                                    className="w-8 h-8 rounded-full hover:bg-error-container text-error flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => navigate(`/classes/${c._id}/students`)}
                                  title="View Class Students"
                                  className="w-8 h-8 rounded-full hover:bg-surface-container text-on-surface-variant group-hover:text-primary flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <ChevronRight className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Card List */}
                <div className="md:hidden divide-y divide-outline-variant/60">
                  {filteredClasses.map((c) => {
                    const label = formatTemplateLabel(c);
                    const summary = c.accountSummary;
                    const needsSettlement =
                      Boolean(summary?.isExpired && (summary?.unsettledStudents ?? 0) > 0);
                    const closedWithReason = summary?.status === 'EXPIRED_CLOSED_WITH_REASON';

                    return (
                      <div
                        key={c._id}
                        onClick={() => navigate(`/classes/${c._id}/students`)}
                        className={`p-4 space-y-3 active:bg-surface-container-low transition-colors cursor-pointer ${
                          needsSettlement ? 'bg-warning-container/25' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-on-surface truncate">
                              {label}
                            </div>
                            <div className="text-xs text-on-surface-variant mt-0.5">
                              Sec {c.section} · {c.academicYear} · Ends{' '}
                              <strong className={summary?.isExpired ? 'text-warning' : 'text-on-surface'}>
                                {formatProgramDate(c.expiresAt)}
                              </strong>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <ProgramAccountStatusBadge summary={summary} />
                          {summary && (
                            <span className="text-[11px] font-medium text-on-surface-variant tabular-nums">
                              {summary.paidStudents}/{summary.totalStudents} paid
                            </span>
                          )}
                        </div>

                        {needsSettlement && summary?.inclusionReason && (
                          <div className="p-2.5 rounded-xl bg-warning-container/65 text-[11px] text-on-warning-container">
                            {summary.inclusionReason}
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="p-2.5 rounded-xl bg-surface-container-low">
                            <div className="text-[10.5px] text-on-surface-variant">Total Fee</div>
                            <div className="font-bold text-on-surface tabular-nums mt-0.5">
                              {formatCurrency(c.totalFee)}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl bg-surface-container-low">
                            <div className="text-[10.5px] text-on-surface-variant">Installments</div>
                            <div className="font-semibold text-on-surface mt-0.5">
                              {c.installmentPlan?.length ?? 0} plan
                              {c.installmentPlan?.length !== 1 ? 's' : ''}
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex flex-wrap items-center justify-end gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {canUpdate && needsSettlement && (
                            <M3Button
                              type="button"
                              variant="tonal"
                              size="sm"
                              onClick={() => setSettlingClassId(c._id)}
                            >
                              <FileCheck2 className="w-3.5 h-3.5" />
                              <span>Settle ({summary?.unsettledStudents})</span>
                            </M3Button>
                          )}
                          {canUpdate && closedWithReason && (
                            <M3Button
                              type="button"
                              variant="tonal"
                              size="sm"
                              onClick={() => setSettlingClassId(c._id)}
                            >
                              <FileCheck2 className="w-3.5 h-3.5" />
                              <span>Settlement Reasons</span>
                            </M3Button>
                          )}
                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => setEditingExpiryClass(c)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                              <span>Edit Expiry</span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeletingClassId(c._id)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-error hover:underline cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </M3Card>
        </div>
      )}

      {/* ── Tab 2: Create Template Form ── */}
      {tab === 'create-template' && (
        <M3Card variant="elevated" className="p-5 sm:p-6 max-w-lg">
          <h2 className="text-base font-bold text-on-surface mb-1">Create Class Template</h2>
          <p className="text-xs text-on-surface-variant mb-5">
            Define a reusable class, stream, and board structure.
          </p>

          <form onSubmit={hsTemplate((d) => templateMutation.mutate(d))} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Class *
              </label>
              <input
                {...regTemplate('grade')}
                placeholder="e.g. 11, 12, 10"
                className={`w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest border text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary ${
                  tErrors.grade ? 'border-error' : 'border-outline-variant'
                }`}
              />
              {tErrors.grade && (
                <p className="text-xs text-error mt-1">{tErrors.grade.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Stream (optional)
              </label>
              <input
                {...regTemplate('stream')}
                placeholder="e.g. SCIENCE, COMMERCE, ARTS"
                className="w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Board (optional)
              </label>
              <select
                {...regTemplate('board')}
                className="w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              >
                <option value="">— None (e.g. JEE, NEET) —</option>
                {(['CBSE', 'ICSE', 'STATE', 'IB', 'OTHER'] as Board[]).map((b) =>
                  b ? (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ) : null
                )}
              </select>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <M3Button
                type="button"
                variant="outlined"
                size="sm"
                onClick={() => {
                  setTab('classes');
                  resetTemplate();
                }}
              >
                Cancel
              </M3Button>
              <M3Button type="submit" variant="filled" size="sm" disabled={templateMutation.isPending}>
                {templateMutation.isPending ? 'Creating...' : 'Create Template'}
              </M3Button>
            </div>
          </form>
        </M3Card>
      )}

      {/* ── Tab 3: Create Academic Class Form ── */}
      {tab === 'create-class' && (
        <M3Card variant="elevated" className="p-5 sm:p-6 max-w-2xl">
          <h2 className="text-base font-bold text-on-surface mb-1">Create Academic Class</h2>
          <p className="text-xs text-on-surface-variant mb-5">
            Assign a template to an academic year, set total fee, and split installments.
          </p>

          <form onSubmit={hsClass((d) => classMutation.mutate(d))} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Class Template *
                </label>
                <select
                  {...regClass('templateId')}
                  className={`w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest border text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary ${
                    cErrors.templateId ? 'border-error' : 'border-outline-variant'
                  }`}
                >
                  <option value="">— Select a template —</option>
                  {templates.map((t) => (
                    <option key={t._id} value={t._id}>
                      Class {t.grade}
                      {t.stream ? ` – ${t.stream}` : ''}
                      {t.board ? ` (${t.board})` : ''}
                    </option>
                  ))}
                </select>
                {templates.length === 0 && (
                  <p className="text-xs text-amber-600 mt-1">
                    No templates yet — create a template first.
                  </p>
                )}
                {cErrors.templateId && (
                  <p className="text-xs text-error mt-1">{cErrors.templateId.message}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Academic Year *
                </label>
                <input
                  {...regClass('academicYear')}
                  placeholder="e.g. 2026-27"
                  className={`w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest border text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary ${
                    cErrors.academicYear ? 'border-error' : 'border-outline-variant'
                  }`}
                />
                {cErrors.academicYear && (
                  <p className="text-xs text-error mt-1">{cErrors.academicYear.message}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Section *
                </label>
                <input
                  {...regClass('section')}
                  placeholder="e.g. A, B"
                  className={`w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest border text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary ${
                    cErrors.section ? 'border-error' : 'border-outline-variant'
                  }`}
                />
                {cErrors.section && (
                  <p className="text-xs text-error mt-1">{cErrors.section.message}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Total Fee (₹) *
                </label>
                <input
                  {...regClass('totalFee', { valueAsNumber: true })}
                  type="number"
                  min={0}
                  placeholder="e.g. 50000"
                  className={`w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest border text-sm text-on-surface tabular-nums focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary ${
                    cErrors.totalFee ? 'border-error' : 'border-outline-variant'
                  }`}
                />
                {cErrors.totalFee && (
                  <p className="text-xs text-error mt-1">{cErrors.totalFee.message}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Program Expiration Date *
                </label>
                <input
                  {...regClass('expiresAt')}
                  type="date"
                  className={`w-full h-11 px-3.5 rounded-xl bg-surface-container-lowest border text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary ${
                    cErrors.expiresAt ? 'border-error' : 'border-outline-variant'
                  }`}
                />
                <p className="text-[11px] text-on-surface-variant mt-1">
                  Active through this date; once expired and all fees are cleared (or remaining unpaid students are settled with a reason), its collected and balance totals are removed from accounts.
                </p>
                {cErrors.expiresAt && (
                  <p className="text-xs text-error mt-1">{cErrors.expiresAt.message}</p>
                )}
              </div>
            </div>

            {/* Dynamic Installment Plan */}
            <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/50 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                  Installment Plan
                </span>
                <M3Button
                  type="button"
                  variant="tonal"
                  size="sm"
                  onClick={() =>
                    append({ installmentNo: fields.length + 1, dueDate: '', amount: 0 })
                  }
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Installment</span>
                </M3Button>
              </div>

              <div className="space-y-2.5">
                {fields.map((field, idx) => (
                  <div
                    key={field.id}
                    className="grid grid-cols-12 gap-2.5 items-end"
                  >
                    <div className="col-span-3 sm:col-span-2">
                      <label className="block text-[11px] font-medium text-on-surface-variant mb-1">
                        No.
                      </label>
                      <input
                        {...regClass(`installmentPlan.${idx}.installmentNo`, {
                          valueAsNumber: true,
                        })}
                        type="number"
                        readOnly
                        defaultValue={idx + 1}
                        className="w-full h-10 px-2.5 rounded-xl bg-surface-container border border-outline-variant/60 text-xs font-mono font-semibold text-on-surface text-center"
                      />
                    </div>
                    <div className="col-span-9 sm:col-span-5">
                      <label className="block text-[11px] font-medium text-on-surface-variant mb-1">
                        Due Date
                      </label>
                      <input
                        {...regClass(`installmentPlan.${idx}.dueDate`)}
                        type="date"
                        className="w-full h-10 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div className="col-span-10 sm:col-span-4">
                      <label className="block text-[11px] font-medium text-on-surface-variant mb-1">
                        Amount (₹)
                      </label>
                      <input
                        {...regClass(`installmentPlan.${idx}.amount`, {
                          valueAsNumber: true,
                        })}
                        type="number"
                        min={0}
                        placeholder="Amount"
                        className="w-full h-10 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs text-on-surface tabular-nums focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1 flex justify-end pb-1">
                      {fields.length > 1 && (
                        <button
                          type="button"
                          onClick={() => remove(idx)}
                          className="w-8 h-8 rounded-full hover:bg-error-container text-error flex items-center justify-center transition-colors cursor-pointer"
                          title="Remove installment"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div
                className={`p-3 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2 ${
                  feeMatches
                    ? 'bg-tertiary-container/70 text-on-tertiary-container'
                    : 'bg-surface-container text-on-surface-variant'
                }`}
              >
                <span>
                  Installment sum: <strong className="tabular-nums">{formatCurrency(installmentSum)}</strong>
                </span>
                {watchedTotalFee > 0 && (
                  <span className="inline-flex items-center gap-1 font-semibold">
                    {feeMatches ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Matches total fee
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3.5 h-3.5 text-error" /> Must equal{' '}
                        {formatCurrency(watchedTotalFee)}
                      </>
                    )}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <M3Button
                type="button"
                variant="outlined"
                size="sm"
                onClick={() => {
                  setTab('classes');
                  resetClass();
                }}
              >
                Cancel
              </M3Button>
              <M3Button type="submit" variant="filled" size="sm" disabled={classMutation.isPending}>
                {classMutation.isPending ? 'Creating...' : 'Create Class'}
              </M3Button>
            </div>
          </form>
        </M3Card>
      )}

      {/* ── Delete Class Confirmation Modal ── */}
      <ConfirmModal
        open={!!deletingClassId}
        onClose={() => setDeletingClassId(null)}
        onConfirm={() => deletingClassId && deleteMutation.mutate(deletingClassId)}
        title="Delete Academic Class"
        message="Are you sure you want to delete this class? This action cannot be undone."
        variant="danger"
        loading={deleteMutation.isPending}
      />

      {/* ── Reopen Program Accounts Confirmation Modal ── */}
      <ConfirmModal
        open={!!reopeningClassId}
        onClose={() => setReopeningClassId(null)}
        onConfirm={() => reopeningClassId && reopenMutation.mutate(reopeningClassId)}
        title="Reopen Program in Active Accounts"
        message="This clears the assigned settlement reasons on unpaid students so this expired program is included back in active accounts until resolved. Continue?"
        variant="primary"
        loading={reopenMutation.isPending}
      />

      {/* ── Edit Program Expiration Modal ── */}
      <EditExpirationModal
        open={!!editingExpiryClass}
        onClose={() => setEditingExpiryClass(null)}
        classId={editingExpiryClass?._id ?? null}
        classNameLabel={
          editingExpiryClass
            ? `${formatTemplateLabel(editingExpiryClass)} · Sec ${editingExpiryClass.section} (${editingExpiryClass.academicYear})`
            : ''
        }
        academicYear={editingExpiryClass?.academicYear}
        currentExpiresAt={editingExpiryClass?.expiresAt}
      />

      {/* ── Settle Remaining Unpaid Fees Modal ── */}
      <SettleRemainingModal
        open={!!settlingClassId}
        onClose={() => setSettlingClassId(null)}
        classId={settlingClassId}
      />
    </div>
  );
}
