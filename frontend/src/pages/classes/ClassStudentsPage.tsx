import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  Filter,
  Pencil,
  RotateCcw,
  Search,
  Users,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import { M3Button, M3Card, M3Chip, M3MetricCard } from '../../components/m3/M3Components';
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
import apiClient from '../../api/client';
import { formatCurrency } from '../../utils/currency';
import { formatProgramDate } from '../../utils/programDates';
import type { AcademicClass, ClassTemplate, Enrollment, Student, StudentStatus } from '../../types';

type PopulatedEnrollment = Omit<Enrollment, 'studentId'> & {
  studentId: Student | string;
};

const STUDENT_STATUS_BADGE: Record<StudentStatus, { label: string; cls: string }> = {
  ACTIVE: {
    label: 'Active',
    cls: 'bg-tertiary-container text-on-tertiary-container',
  },
  DROPPED: {
    label: 'Dropped',
    cls: 'bg-error-container text-on-error-container',
  },
  PASSED_OUT: {
    label: 'Passed Out',
    cls: 'bg-surface-container-high text-on-surface-variant',
  },
};

function resolveStudent(studentId: Student | string | null | undefined): Student | null {
  if (!studentId || typeof studentId === 'string') return null;
  return studentId;
}

function getPaidInstallmentsCount(enrollment: PopulatedEnrollment, academicClass?: AcademicClass): number {
  const paid = enrollment.netFee - (enrollment.outstandingBalance ?? 0);
  const plan = [...(academicClass?.installmentPlan || [])].sort(
    (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
  );
  let cumulative = 0;
  let paidCount = 0;
  for (const inst of plan) {
    cumulative += inst.amount;
    if (paid >= cumulative) {
      paidCount += 1;
    } else {
      break;
    }
  }
  return paidCount;
}

function formatShortDate(dateValue?: string): string {
  if (!dateValue) return '—';
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function ClassStudentsPage() {
  const { classId } = useParams<{ classId: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);
  const canUpdateClass = usePermission('UPDATE_CLASS');

  const [search, setSearch] = useState('');
  const [filterPaidInstallments, setFilterPaidInstallments] = useState<'all' | number>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'paid' | 'pending'>('all');
  const [expiryModalOpen, setExpiryModalOpen] = useState(false);
  const [settleModalOpen, setSettleModalOpen] = useState(false);
  const [reopenModalOpen, setReopenModalOpen] = useState(false);

  const reopenMutation = useMutation({
    mutationFn: () => classesService.reopenAccounts(classId!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['academic-class', classId] });
      qc.invalidateQueries({ queryKey: ['class-enrollments', classId] });
      qc.invalidateQueries({ queryKey: ['academic-classes'] });
      qc.invalidateQueries({ queryKey: ['eagle-eye'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['report-daily'] });
      toast.success('Program reopened in active accounts');
      setReopenModalOpen(false);
    },
    onError: () => {
      toast.error('Failed to reopen program accounts');
    },
  });

  const { data: classRes, isLoading: classLoading } = useQuery({
    queryKey: ['academic-class', classId],
    queryFn: () => classesService.getClass(classId!),
    enabled: Boolean(classId),
  });

  const { data: enrollmentsRes, isLoading: enrollLoading } = useQuery({
    queryKey: ['class-enrollments', classId],
    queryFn: () => apiClient.get<{ data: PopulatedEnrollment[] }>(`/enrollments?classId=${classId}&limit=500`),
    enabled: Boolean(classId),
  });

  const academicClass = classRes?.data?.data;
  const template: ClassTemplate | null =
    academicClass && typeof academicClass.templateId === 'object'
      ? (academicClass.templateId as ClassTemplate)
      : null;

  const activeEnrollments = useMemo(() => {
    const raw = enrollmentsRes?.data?.data ?? [];
    return raw.filter((e) => e.status !== 'CANCELLED');
  }, [enrollmentsRes?.data?.data]);

  const sortedPlan = useMemo(
    () =>
      [...(academicClass?.installmentPlan || [])].sort(
        (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
      ),
    [academicClass?.installmentPlan]
  );

  const filteredEnrollments = useMemo(() => {
    return activeEnrollments.filter((e) => {
      const student = resolveStudent(e.studentId);
      const name = student ? `${student.firstName} ${student.lastName}`.toLowerCase() : '';
      const admNo = student?.admissionNumber?.toLowerCase() ?? '';
      const query = search.trim().toLowerCase();

      if (query && !name.includes(query) && !admNo.includes(query)) return false;

      if (filterPaidInstallments !== 'all') {
        const paidCount = getPaidInstallmentsCount(e, academicClass);
        if (paidCount !== filterPaidInstallments) return false;
      }

      const outstanding = e.outstandingBalance ?? 0;
      if (filterStatus === 'paid' && outstanding > 0) return false;
      if (filterStatus === 'pending' && outstanding <= 0) return false;

      return true;
    });
  }, [activeEnrollments, search, filterPaidInstallments, filterStatus, academicClass]);

  const stats = useMemo(
    () => ({
      total: activeEnrollments.length,
      paid: activeEnrollments.filter((e) => (e.outstandingBalance ?? 0) <= 0).length,
      pending: activeEnrollments.filter((e) => (e.outstandingBalance ?? 0) > 0).length,
    }),
    [activeEnrollments]
  );

  const downloadExcel = useCallback(() => {
    if (!academicClass || filteredEnrollments.length === 0) return;

    const totalFee = filteredEnrollments.reduce((sum, e) => sum + e.netFee, 0);
    const totalOutstanding = filteredEnrollments.reduce((sum, e) => sum + (e.outstandingBalance ?? 0), 0);
    const totalPaid = totalFee - totalOutstanding;
    const paidStudentsCount = filteredEnrollments.filter((e) => (e.outstandingBalance ?? 0) <= 0).length;
    const pendingStudentsCount = filteredEnrollments.length - paidStudentsCount;

    const programTitle = template
      ? `Class ${template.grade}${template.stream ? ` - ${template.stream}` : ''}`
      : 'Class';

    type ExcelCell = string | number | { v: number | string; t: 'n' | 's'; z?: string };
    const rows: ExcelCell[][] = [
      ['NEW CAREER POINT — FEE REPORT'],
      [`Program: ${programTitle} | Section: ${academicClass.section} | Academic Year: ${academicClass.academicYear}`],
      [
        `Generated: ${new Date().toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })}`,
      ],
      [],
      ['SUMMARY'],
      ['Total Students:', filteredEnrollments.length],
      ['Fully Paid:', paidStudentsCount],
      ['Pending Payment:', pendingStudentsCount],
      ['Total Fee Expected:', { v: totalFee, t: 'n', z: '"₹"#,##0' }],
      ['Total Collected:', { v: totalPaid, t: 'n', z: '"₹"#,##0' }],
      ['Total Outstanding:', { v: totalOutstanding, t: 'n', z: '"₹"#,##0' }],
      [],
      [
        'S.No',
        'Admission No.',
        'Student Name',
        'Phone',
        'Admission Date',
        'Status',
        'Net Fee (₹)',
        'Paid (₹)',
        'Outstanding (₹)',
        'Installments Paid',
        'Fee Status',
      ],
    ];

    filteredEnrollments.forEach((e, idx) => {
      const student = resolveStudent(e.studentId);
      const paid = e.netFee - (e.outstandingBalance ?? 0);
      const outstanding = e.outstandingBalance ?? 0;
      const paidCount = getPaidInstallmentsCount(e, academicClass);
      const feeStatus = outstanding <= 0 ? 'PAID' : paidCount > 0 ? 'PARTIAL' : 'PENDING';

      rows.push([
        idx + 1,
        student?.admissionNumber || '—',
        student ? `${student.firstName} ${student.lastName}` : '—',
        student?.phone || '—',
        formatShortDate(e.createdAt),
        student?.status || 'ACTIVE',
        { v: e.netFee, t: 'n', z: '"₹"#,##0' },
        { v: paid, t: 'n', z: '"₹"#,##0' },
        { v: outstanding, t: 'n', z: '"₹"#,##0' },
        `${paidCount}/${sortedPlan.length}`,
        feeStatus,
      ]);
    });

    rows.push([]);
    rows.push([
      '',
      '',
      'TOTAL',
      '',
      '',
      '',
      { v: totalFee, t: 'n', z: '"₹"#,##0' },
      { v: totalPaid, t: 'n', z: '"₹"#,##0' },
      { v: totalOutstanding, t: 'n', z: '"₹"#,##0' },
      '',
      '',
    ]);

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 15 },
      { wch: 24 },
      { wch: 14 },
      { wch: 14 },
      { wch: 12 },
      { wch: 14 },
      { wch: 14 },
      { wch: 15 },
      { wch: 16 },
      { wch: 12 },
    ];
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 10 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 10 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 10 } },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Student Report');

    const fileName = `${template?.grade || 'Class'}_${academicClass.section}_${academicClass.academicYear}_Report.xlsx`.replace(
      /[^a-zA-Z0-9._-]/g,
      '_'
    );
    XLSX.writeFile(wb, fileName);
  }, [academicClass, filteredEnrollments, sortedPlan.length, template]);

  const classTitle = template
    ? `Class ${template.grade}${template.stream ? ` · ${template.stream}` : ''}`
    : 'Class Students';
  const classSubtitle = academicClass
    ? `Section ${academicClass.section}${template?.board ? ` · ${template.board}` : ''} · ${academicClass.academicYear}`
    : 'Loading program roster...';

  useEffect(() => {
    setTopBar({
      title: classTitle,
      subtitle: classSubtitle,
      actions: (
        <div className="flex items-center gap-2">
          <M3Button variant="outlined" size="sm" onClick={() => navigate('/classes')}>
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Back to Classes</span>
          </M3Button>
          <M3Button
            variant="tonal"
            size="sm"
            onClick={downloadExcel}
            disabled={filteredEnrollments.length === 0}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </M3Button>
        </div>
      ),
    });
  }, [setTopBar, classTitle, classSubtitle, navigate, downloadExcel, filteredEnrollments.length]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  const isLoading = classLoading || enrollLoading;

  return (
    <div className="space-y-4">
      {/* Compact KPI Row — Student counts only (no institute cumulative totals) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <M3MetricCard
          label="Total Students"
          value={stats.total}
          caption="Active class placements"
          icon={Users}
          tone="neutral"
          onClick={() => setFilterStatus('all')}
        />
        <M3MetricCard
          label="Fully Paid"
          value={stats.paid}
          caption={stats.total > 0 ? `${Math.round((stats.paid / stats.total) * 100)}% cleared` : 'Zero balance'}
          icon={CheckCircle2}
          tone="primary"
          onClick={() => setFilterStatus((prev) => (prev === 'paid' ? 'all' : 'paid'))}
        />
        <M3MetricCard
          label="Fee Pending"
          value={stats.pending}
          caption="Students with due balance"
          icon={AlertCircle}
          tone="danger"
          onClick={() => setFilterStatus((prev) => (prev === 'pending' ? 'all' : 'pending'))}
        />
      </div>

      {/* Program Expiration & Accounts Lifecycle Banner */}
      {academicClass && (
        <M3Card
          variant={academicClass.accountSummary?.status === 'EXPIRED_PENDING_CLEARANCE' ? 'outlined' : 'filled'}
          className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
            academicClass.accountSummary?.status === 'EXPIRED_PENDING_CLEARANCE'
              ? 'border-warning/35 bg-warning-container/60'
              : ''
          }`}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ProgramAccountStatusBadge summary={academicClass.accountSummary} />
              <span className="text-xs font-medium text-on-surface flex items-center gap-1.5">
                <CalendarClock className="w-3.5 h-3.5 text-primary" />
                <span>
                  {academicClass.expiresAt
                    ? `${academicClass.accountSummary?.isExpired ? 'Ended' : 'Ends'} ${formatProgramDate(
                        academicClass.expiresAt
                      )}`
                    : 'No expiration date set'}
                </span>
              </span>
            </div>

            {academicClass.accountSummary?.status === 'EXPIRED_PENDING_CLEARANCE' && (
              <p className="text-xs text-on-warning-container font-medium flex items-start gap-1.5">
                <Clock className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" />
                <span>
                  {academicClass.accountSummary.inclusionReason} Settle remaining students with reasons to remove this session from active accounts.
                </span>
              </p>
            )}

            {academicClass.accountSummary?.status === 'EXPIRED_CLOSED_WITH_REASON' && (
              <p className="text-xs text-on-surface-variant">
                Removed from active accounts ({academicClass.accountSummary.settledUnpaidStudents} unpaid student
                {academicClass.accountSummary.settledUnpaidStudents !== 1 ? 's' : ''} closed with reasons). Individual unpaid fee balances remain preserved below.
              </p>
            )}

            {academicClass.accountSummary?.status === 'EXPIRED_SETTLED' && (
              <p className="text-xs text-on-surface-variant">
                All student fees cleared and expiration date reached — automatically excluded from active accounts totals.
              </p>
            )}
          </div>

          {canUpdateClass && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {academicClass.accountSummary?.isExpired &&
                (academicClass.accountSummary?.unsettledStudents ?? 0) > 0 && (
                  <M3Button
                    type="button"
                    variant="tonal"
                    size="sm"
                    onClick={() => setSettleModalOpen(true)}
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    <span>Settle remaining ({academicClass.accountSummary.unsettledStudents})</span>
                  </M3Button>
                )}

              {academicClass.accountSummary?.status === 'EXPIRED_CLOSED_WITH_REASON' && (
                <>
                  <M3Button
                    type="button"
                    variant="tonal"
                    size="sm"
                    onClick={() => setSettleModalOpen(true)}
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    <span>Settlement Reasons</span>
                  </M3Button>
                  <M3Button
                    type="button"
                    variant="outlined"
                    size="sm"
                    onClick={() => setReopenModalOpen(true)}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reopen Accounts</span>
                  </M3Button>
                </>
              )}

              <M3Button type="button" variant="outlined" size="sm" onClick={() => setExpiryModalOpen(true)}>
                <CalendarClock className="w-3.5 h-3.5" />
                <span>{academicClass.expiresAt ? 'Edit Expiry' : 'Set Expiry'}</span>
              </M3Button>
            </div>
          )}
        </M3Card>
      )}

      {/* M3 Filter & Search Toolbar */}
      <M3Card variant="outlined" className="p-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student name or admission number..."
              className="w-full h-10 pl-10 pr-9 rounded-full bg-surface-container border border-outline-variant/60 text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-on-surface-variant hover:bg-surface-container-high cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Installment Count Select */}
            <label className="inline-flex items-center gap-2 h-9 px-3.5 rounded-full bg-surface-container border border-outline-variant/60 text-xs font-medium text-on-surface cursor-pointer">
              <Filter className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
              <select
                value={filterPaidInstallments}
                onChange={(e) =>
                  setFilterPaidInstallments(e.target.value === 'all' ? 'all' : Number(e.target.value))
                }
                className="bg-transparent text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="all">All Installments</option>
                <option value="0">0 Paid</option>
                {sortedPlan.map((_, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    {idx + 1} Installment{idx > 0 ? 's' : ''} Paid
                  </option>
                ))}
              </select>
            </label>

            {/* M3 Status Filter Chips */}
            <div className="flex items-center gap-1.5">
              <M3Chip selected={filterStatus === 'all'} onClick={() => setFilterStatus('all')}>
                All ({stats.total})
              </M3Chip>
              <M3Chip selected={filterStatus === 'paid'} onClick={() => setFilterStatus('paid')}>
                Paid ({stats.paid})
              </M3Chip>
              <M3Chip selected={filterStatus === 'pending'} onClick={() => setFilterStatus('pending')}>
                Pending ({stats.pending})
              </M3Chip>
            </div>
          </div>
        </div>
      </M3Card>

      {/* Roster Card */}
      <M3Card variant="elevated" className="overflow-hidden">
        {isLoading ? (
          <div className="p-4 space-y-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-14 rounded-xl bg-surface-container animate-pulse"
              />
            ))}
          </div>
        ) : filteredEnrollments.length === 0 ? (
          <div className="p-4">
            <EmptyState
              type="students"
              title={activeEnrollments.length === 0 ? 'No students enrolled yet' : 'No matching students'}
              description={
                activeEnrollments.length === 0
                  ? 'Enroll students into this class to track their installments and ledger balances.'
                  : 'Try adjusting your search query or installment filter criteria.'
              }
            />
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-outline-variant/60 bg-surface-container-low/80 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-3">Adm. No.</th>
                    <th className="py-3 px-3">Admitted</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Net Fee</th>
                    <th className="py-3 px-3 text-right">Paid</th>
                    <th className="py-3 px-3 text-right">Outstanding</th>
                    <th className="py-3 px-3">Installments</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/45 text-sm">
                  {filteredEnrollments.map((enrollment) => {
                    const student = resolveStudent(enrollment.studentId);
                    const outstanding = enrollment.outstandingBalance ?? 0;
                    const paid = enrollment.netFee - outstanding;
                    const paidCount = getPaidInstallmentsCount(enrollment, academicClass);
                    const statusBadge = STUDENT_STATUS_BADGE[student?.status ?? 'ACTIVE'];
                    const initials = student
                      ? `${student.firstName.charAt(0)}${student.lastName?.charAt(0) ?? ''}`.toUpperCase()
                      : '?';

                    return (
                      <tr
                        key={enrollment._id}
                        className="hover:bg-surface-container-low/70 transition-colors"
                      >
                        <td className="py-3 px-4 max-w-[220px]">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-xs shrink-0">
                              {initials}
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-on-surface truncate">
                                <TruncatedText
                                  text={student ? `${student.firstName} ${student.lastName}` : 'Unknown Student'}
                                />
                              </div>
                              {student?.phone && (
                                <div className="text-[11px] text-on-surface-variant font-mono">
                                  {student.phone}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-on-surface-variant">
                          {student?.admissionNumber || '—'}
                        </td>
                        <td className="py-3 px-3 text-xs text-on-surface-variant whitespace-nowrap">
                          {formatShortDate(enrollment.createdAt)}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusBadge.cls}`}
                          >
                            {statusBadge.label}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-on-surface tabular-nums whitespace-nowrap">
                          {formatCurrency(enrollment.netFee)}
                        </td>
                        <td className="py-3 px-3 text-right font-semibold text-tertiary tabular-nums whitespace-nowrap">
                          {formatCurrency(paid)}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                            outstanding > 0 ? 'text-error' : 'text-on-surface-variant'
                          }`}
                        >
                          <div>{formatCurrency(outstanding)}</div>
                          {outstanding > 0 && enrollment.accountSettlement?.reason && (
                            <div
                              title={`Account closure reason: ${enrollment.accountSettlement.reason}`}
                              className="inline-flex items-center mt-0.5 px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-semibold max-w-[170px] truncate"
                            >
                              Closed: {enrollment.accountSettlement.reason}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1">
                            {sortedPlan.length === 0 ? (
                              <span className="text-xs text-on-surface-variant">—</span>
                            ) : (
                              sortedPlan.map((inst, idx) => {
                                const isPaid = idx < paidCount;
                                return (
                                  <span
                                    key={inst.installmentNo}
                                    title={`Installment ${inst.installmentNo}: ${formatCurrency(inst.amount)} (${
                                      isPaid ? 'Paid' : 'Pending'
                                    })`}
                                    className={`w-6 h-6 rounded-md text-[11px] font-bold inline-flex items-center justify-center transition-colors ${
                                      isPaid
                                        ? 'bg-tertiary-container text-on-tertiary-container border border-tertiary/25'
                                        : 'bg-surface-container text-on-surface-variant border border-outline-variant/70'
                                    }`}
                                  >
                                    {idx + 1}
                                  </span>
                                );
                              })
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                navigate(
                                  `/ledger?studentId=${student?._id || ''}&enrollmentId=${enrollment._id}`
                                )
                              }
                              className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-secondary-container text-on-secondary-container text-xs font-semibold hover:brightness-95 transition-all cursor-pointer"
                              title="Open student fee ledger"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>Ledger</span>
                              <ExternalLink className="w-3 h-3 opacity-70" />
                            </button>
                            {student?._id && (
                              <button
                                type="button"
                                onClick={() => navigate(`/students/${student._id}/edit`)}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-outline-variant text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
                                title="Edit student profile"
                                aria-label="Edit student profile"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-outline-variant/50">
              {filteredEnrollments.map((enrollment) => {
                const student = resolveStudent(enrollment.studentId);
                const outstanding = enrollment.outstandingBalance ?? 0;
                const paid = enrollment.netFee - outstanding;
                const paidCount = getPaidInstallmentsCount(enrollment, academicClass);
                const statusBadge = STUDENT_STATUS_BADGE[student?.status ?? 'ACTIVE'];
                const initials = student
                  ? `${student.firstName.charAt(0)}${student.lastName?.charAt(0) ?? ''}`.toUpperCase()
                  : '?';

                return (
                  <div key={enrollment._id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-sm shrink-0">
                          {initials}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-on-surface truncate">
                            {student ? `${student.firstName} ${student.lastName}` : 'Unknown Student'}
                          </div>
                          <div className="text-xs text-on-surface-variant font-mono truncate">
                            {student?.admissionNumber || '—'} · {formatShortDate(enrollment.createdAt)}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${statusBadge.cls}`}
                      >
                        {statusBadge.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-container-low p-2.5 text-center">
                      <div>
                        <div className="text-[10px] font-medium uppercase text-on-surface-variant">
                          Net Fee
                        </div>
                        <div className="text-xs font-bold text-on-surface tabular-nums mt-0.5">
                          {formatCurrency(enrollment.netFee)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-medium uppercase text-on-surface-variant">
                          Paid
                        </div>
                        <div className="text-xs font-bold text-tertiary tabular-nums mt-0.5">
                          {formatCurrency(paid)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-medium uppercase text-on-surface-variant">
                          Due
                        </div>
                        <div
                          className={`text-xs font-bold tabular-nums mt-0.5 ${
                            outstanding > 0 ? 'text-error' : 'text-on-surface-variant'
                          }`}
                        >
                          {formatCurrency(outstanding)}
                        </div>
                      </div>
                    </div>

                    {outstanding > 0 && enrollment.accountSettlement?.reason && (
                      <div className="px-2.5 py-1.5 rounded-xl bg-secondary-container/70 text-on-secondary-container text-[11px]">
                        Account closed (fee remains unpaid): <strong>{enrollment.accountSettlement.reason}</strong>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span className="text-[11px] font-medium text-on-surface-variant mr-1">
                          Inst:
                        </span>
                        {sortedPlan.map((inst, idx) => {
                          const isPaid = idx < paidCount;
                          return (
                            <span
                              key={inst.installmentNo}
                              className={`w-6 h-6 rounded-md text-[11px] font-bold inline-flex items-center justify-center ${
                                isPaid
                                  ? 'bg-tertiary-container text-on-tertiary-container'
                                  : 'bg-surface-container text-on-surface-variant border border-outline-variant/70'
                              }`}
                            >
                              {idx + 1}
                            </span>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {student?._id && (
                          <button
                            type="button"
                            onClick={() => navigate(`/students/${student._id}/edit`)}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-outline-variant text-on-surface-variant hover:bg-surface-container cursor-pointer"
                            aria-label="Edit student"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <M3Button
                          variant="tonal"
                          size="sm"
                          onClick={() =>
                            navigate(
                              `/ledger?studentId=${student?._id || ''}&enrollmentId=${enrollment._id}`
                            )
                          }
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>Ledger</span>
                        </M3Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </M3Card>

      {academicClass && (
        <>
          <EditExpirationModal
            open={expiryModalOpen}
            onClose={() => setExpiryModalOpen(false)}
            classId={academicClass._id}
            classNameLabel={`${classTitle} · ${classSubtitle}`}
            academicYear={academicClass.academicYear}
            currentExpiresAt={academicClass.expiresAt}
          />
          <SettleRemainingModal
            open={settleModalOpen}
            onClose={() => setSettleModalOpen(false)}
            classId={academicClass._id}
          />
          <ConfirmModal
            open={reopenModalOpen}
            onClose={() => setReopenModalOpen(false)}
            onConfirm={() => reopenMutation.mutate()}
            title="Reopen Program in Active Accounts"
            message="This clears the assigned settlement reasons on unpaid students so this expired program is included back in active accounts until resolved. Continue?"
            variant="primary"
            loading={reopenMutation.isPending}
          />
        </>
      )}
    </div>
  );
}
