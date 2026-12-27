import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import * as XLSX from 'xlsx';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Archive,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  Filter,
  IndianRupee,
  Printer,
  RefreshCw,
  Search,
  Send,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { M3Button, M3Card, M3MetricCard } from '../../components/m3/M3Components';
import { SettleRemainingModal } from '../../components/classes/ProgramAccountModals';
import { useTopBarStore } from '../../store/topBarStore';
import { usePermission } from '../../hooks/usePermission';
import apiClient from '../../api/client';
import { formatCurrency } from '../../utils/currency';
import { formatProgramDate } from '../../utils/programDates';
import { downloadElementAsPdf } from '../../utils/reportPdf';
import type { ApiResponse, ProgramAccountStatus } from '../../types';

interface EagleEyeStudentRow {
  enrollmentId?: string;
  name: string;
  admissionNumber: string;
  netFee: number;
  paid: number;
  outstanding: number;
  settlementReason?: string | null;
}

interface EagleEyeClassGroup {
  classId: string;
  className: string;
  academicYear: string;
  expiresAt: string | null;
  accountStatus: ProgramAccountStatus;
  totalClassStudents: number;
  clearedStudentsCount: number;
  pendingStudentsCount: number;
  unsettledStudentsCount: number;
  settledUnpaidStudentsCount: number;
  classTotalNetFee: number;
  classTotalCollected: number;
  inclusionReason: string | null;
  enrolled: number;
  totalFees: number;
  collected: number;
  outstanding: number;
  students: EagleEyeStudentRow[];
}

interface ClosedExpiredProgramSummary {
  classId: string;
  className: string;
  academicYear: string;
  expiresAt: string | null;
  status: ProgramAccountStatus;
  totalStudents: number;
  paidStudents: number;
  settledUnpaidStudents: number;
  closedAt: string | null;
  closureNote: string | null;
  historicalCollected: number;
  historicalUnpaid: number;
}

interface EagleEyeReport {
  generatedAt: string;
  availableAcademicYears: string[];
  institution: {
    totalEnrolled: number;
    totalFees: number;
    totalCollected: number;
    totalOutstanding: number;
    expiredPendingClearanceCount?: number;
    closedExpiredClassesCount?: number;
  };
  byClass: EagleEyeClassGroup[];
  closedExpiredPrograms?: ClosedExpiredProgramSummary[];
  atRisk: (EagleEyeStudentRow & { className: string; academicYear: string })[];
}

const pct = (collected: number, total: number): number =>
  total > 0 ? Math.round((collected / total) * 100) : 0;

function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err) {
    const resp = (err as { response?: { data?: { error?: string; message?: string } } }).response;
    if (resp?.data?.error) return resp.data.error;
    if (resp?.data?.message) return resp.data.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function getStudentDueBadge(outstanding: number, netFee: number): { label: string; cls: string } {
  if (outstanding <= 0) {
    return { label: 'Cleared', cls: 'bg-tertiary-container text-on-tertiary-container' };
  }
  if (outstanding > netFee * 0.5) {
    return { label: 'High Due', cls: 'bg-error-container text-on-error-container' };
  }
  return { label: 'Partial', cls: 'bg-secondary-container text-on-secondary-container' };
}

function ClassSection({
  group,
  search,
  canUpdateClass,
  onSettleClick,
}: {
  group: EagleEyeClassGroup;
  search: string;
  canUpdateClass: boolean;
  onSettleClick: (classId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const collPct = pct(group.collected, group.totalFees);
  const isExpiredPending = group.accountStatus === 'EXPIRED_PENDING_CLEARANCE';

  const filtered = useMemo(() => {
    if (!search.trim()) return group.students;
    const q = search.trim().toLowerCase();
    return group.students.filter(
      (s) => s.name.toLowerCase().includes(q) || s.admissionNumber.toLowerCase().includes(q)
    );
  }, [group.students, search]);

  if (search.trim() && filtered.length === 0) return null;

  return (
    <M3Card
      variant="outlined"
      className={`overflow-hidden ${isExpiredPending ? 'border-warning/40' : ''}`}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((o) => !o);
          }
        }}
        className={`w-full p-4 sm:px-5 transition-colors text-left cursor-pointer space-y-3 ${
          isExpiredPending
            ? 'bg-warning-container/40 hover:bg-warning-container/55'
            : 'bg-surface-container-low/75 hover:bg-surface-container'
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="text-on-surface-variant shrink-0 mt-0.5">
              {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </span>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-on-surface">{group.className}</span>
                {isExpiredPending && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container border border-warning/25 text-[10.5px] font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-warning shrink-0" />
                    Expired · Held in accounts
                  </span>
                )}
              </div>
              <div className="text-xs text-on-surface-variant flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>
                  {group.enrolled} unpaid (of {group.totalClassStudents} students) · {group.academicYear}
                </span>
                {group.expiresAt && (
                  <span className={`inline-flex items-center gap-1 ${isExpiredPending ? 'text-warning font-medium' : ''}`}>
                    · <CalendarClock className="w-3 h-3" />{' '}
                    {isExpiredPending ? `Ended ${formatProgramDate(group.expiresAt)}` : `Ends ${formatProgramDate(group.expiresAt)}`}
                  </span>
                )}
              </div>
              {isExpiredPending && group.inclusionReason && (
                <div className="text-[11px] font-medium text-on-warning-container">
                  {group.inclusionReason}
                </div>
              )}
            </div>
          </div>

          <div className="hidden md:flex items-center gap-5 shrink-0">
            {isExpiredPending && canUpdateClass && group.unsettledStudentsCount > 0 && (
              <M3Button
                type="button"
                variant="tonal"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  onSettleClick(group.classId);
                }}
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>Settle ({group.unsettledStudentsCount})</span>
              </M3Button>
            )}

            <div className="text-right min-w-[90px]">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">
                Net Fees
              </div>
              <div className="text-xs font-bold text-on-surface tabular-nums mt-0.5">
                {formatCurrency(group.totalFees)}
              </div>
            </div>

            <div className="text-right min-w-[105px]">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">
                Collected
              </div>
              <div className="text-xs font-bold text-primary tabular-nums mt-0.5">
                {formatCurrency(group.collected)}
              </div>
              <div className="w-full h-1.5 rounded-full bg-surface-container-high overflow-hidden mt-1">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-500"
                  style={{ width: `${Math.min(100, collPct)}%` }}
                />
              </div>
            </div>

            <div className="text-right min-w-[90px]">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">
                Outstanding
              </div>
              <div
                className={`text-xs font-bold tabular-nums mt-0.5 ${
                  group.outstanding > 0 ? 'text-error' : 'text-tertiary'
                }`}
              >
                {formatCurrency(group.outstanding)}
              </div>
            </div>

            <div className="min-w-[60px] text-right">
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                  collPct >= 80
                    ? 'bg-tertiary-container text-on-tertiary-container'
                    : collPct >= 50
                    ? 'bg-secondary-container text-on-secondary-container'
                    : 'bg-error-container text-on-error-container'
                }`}
              >
                {collPct}%
              </span>
            </div>
          </div>
        </div>

        {/* Mobile summary + mobile settle action */}
        <div className="md:hidden space-y-2.5 pt-2.5 border-t border-outline-variant/50">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div>
              <div className="text-[10px] uppercase text-on-surface-variant">Collected</div>
              <div className="text-xs font-bold text-primary tabular-nums mt-0.5">
                {formatCurrency(group.collected)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-on-surface-variant">Outstanding</div>
              <div
                className={`text-xs font-bold tabular-nums mt-0.5 ${
                  group.outstanding > 0 ? 'text-error' : 'text-tertiary'
                }`}
              >
                {formatCurrency(group.outstanding)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-on-surface-variant">Rate</div>
              <div className="text-xs font-bold text-on-surface tabular-nums mt-0.5">{collPct}%</div>
            </div>
          </div>
          {isExpiredPending && canUpdateClass && group.unsettledStudentsCount > 0 && (
            <div className="flex justify-end">
              <M3Button
                type="button"
                variant="tonal"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  onSettleClick(group.classId);
                }}
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>Settle remaining ({group.unsettledStudentsCount})</span>
              </M3Button>
            </div>
          )}
        </div>
      </div>

      {open && (
        <div className="border-t border-outline-variant/50">
          {/* Desktop Student Breakdown Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-outline-variant/55 bg-surface-container-lowest text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                  <th className="py-2.5 px-4">Student</th>
                  <th className="py-2.5 px-3">Program</th>
                  <th className="py-2.5 px-3 text-right">Net Fee</th>
                  <th className="py-2.5 px-3 text-right">Paid</th>
                  <th className="py-2.5 px-3 text-right">Outstanding</th>
                  <th className="py-2.5 px-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/40 text-xs">
                {filtered.map((s, idx) => {
                  const badge = getStudentDueBadge(s.outstanding, s.netFee);
                  return (
                    <tr key={`${s.admissionNumber}-${idx}`} className="hover:bg-surface-container-low/65">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-on-surface">{s.name}</div>
                        <div className="text-[11px] font-mono text-on-surface-variant">
                          {s.admissionNumber}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-on-surface-variant">
                        <div className="font-medium text-on-surface">{group.className}</div>
                        <div className="text-[11px]">{group.academicYear}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-on-surface">
                        {formatCurrency(s.netFee)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-tertiary">
                        {formatCurrency(s.paid)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right tabular-nums font-bold ${
                          s.outstanding > 0 ? 'text-error' : 'text-tertiary'
                        }`}
                      >
                        {formatCurrency(s.outstanding)}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-surface-container-low border-t border-outline-variant text-xs font-bold">
                  <td colSpan={2} className="py-2.5 px-4 text-on-surface-variant">
                    Class Total ({group.enrolled} students)
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-on-surface">
                    {formatCurrency(group.totalFees)}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-tertiary">
                    {formatCurrency(group.collected)}
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right tabular-nums ${
                      group.outstanding > 0 ? 'text-error' : 'text-tertiary'
                    }`}
                  >
                    {formatCurrency(group.outstanding)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Mobile Student Rows */}
          <div className="md:hidden divide-y divide-outline-variant/45">
            {filtered.map((s, idx) => {
              const badge = getStudentDueBadge(s.outstanding, s.netFee);
              return (
                <div key={`${s.admissionNumber}-${idx}`} className="p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-on-surface truncate">{s.name}</div>
                      <div className="text-[11px] font-mono text-on-surface-variant">
                        {s.admissionNumber}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center bg-surface-container-low rounded-xl p-2 text-[11px]">
                    <div>
                      <div className="text-on-surface-variant">Net Fee</div>
                      <div className="font-bold text-on-surface tabular-nums">
                        {formatCurrency(s.netFee)}
                      </div>
                    </div>
                    <div>
                      <div className="text-on-surface-variant">Paid</div>
                      <div className="font-bold text-tertiary tabular-nums">
                        {formatCurrency(s.paid)}
                      </div>
                    </div>
                    <div>
                      <div className="text-on-surface-variant">Due</div>
                      <div
                        className={`font-bold tabular-nums ${
                          s.outstanding > 0 ? 'text-error' : 'text-tertiary'
                        }`}
                      >
                        {formatCurrency(s.outstanding)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </M3Card>
  );
}

export function EagleEyePage() {
  const navigate = useNavigate();
  const canView = usePermission('VIEW_REPORT');
  const canUpdateClass = usePermission('UPDATE_CLASS');
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const [search, setSearch] = useState('');
  const [selectedYear, setSelectedYear] = useState('All');
  const [settlingClassId, setSettlingClassId] = useState<string | null>(null);
  const [accountsTab, setAccountsTab] = useState<'active' | 'closed'>('active');

  const { data: res, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['eagle-eye'],
    queryFn: () => apiClient.get<ApiResponse<EagleEyeReport>>('/reports/eagle-eye'),
    enabled: canView,
    staleTime: 2 * 60 * 1000,
  });

  const sendMutation = useMutation({
    mutationFn: () => apiClient.post('/reports/send-now'),
    onSuccess: () => toast.success('Daily report sent successfully'),
    onError: (err: unknown) => toast.error(getApiErrorMessage(err, 'Failed to send report')),
  });

  const report = res?.data?.data;

  const filteredReport = useMemo(() => {
    if (!report) return null;
    if (selectedYear === 'All') return report;

    const filteredByClass = report.byClass.filter((g) => g.academicYear === selectedYear);
    const filteredAtRisk = report.atRisk.filter((s) => s.academicYear === selectedYear);
    const filteredClosed = (report.closedExpiredPrograms ?? []).filter(
      (c) => c.academicYear === selectedYear
    );

    const filteredInstitution = filteredByClass.reduce(
      (acc, g) => ({
        totalEnrolled: acc.totalEnrolled + g.enrolled,
        totalFees: acc.totalFees + g.totalFees,
        totalCollected: acc.totalCollected + g.collected,
        totalOutstanding: acc.totalOutstanding + g.outstanding,
        expiredPendingClearanceCount:
          acc.expiredPendingClearanceCount +
          (g.accountStatus === 'EXPIRED_PENDING_CLEARANCE' ? 1 : 0),
        closedExpiredClassesCount: filteredClosed.length,
      }),
      {
        totalEnrolled: 0,
        totalFees: 0,
        totalCollected: 0,
        totalOutstanding: 0,
        expiredPendingClearanceCount: 0,
        closedExpiredClassesCount: filteredClosed.length,
      }
    );

    return {
      ...report,
      institution: filteredInstitution,
      byClass: filteredByClass,
      closedExpiredPrograms: filteredClosed,
      atRisk: filteredAtRisk,
    };
  }, [report, selectedYear]);

  const barChartData = useMemo(() => {
    if (!filteredReport) return [];
    return filteredReport.byClass.map((g) => ({
      name: g.className,
      Collected: g.collected,
      Outstanding: g.outstanding,
    }));
  }, [filteredReport]);

  const pieChartData = useMemo(() => {
    if (!filteredReport) return [];
    return [
      { name: 'Collected', value: filteredReport.institution.totalCollected, color: '#0B57D0' },
      { name: 'Outstanding', value: filteredReport.institution.totalOutstanding, color: '#B3261E' },
    ];
  }, [filteredReport]);

  const downloadExcel = useCallback(() => {
    if (!filteredReport) return;

    type CellValue = string | number;
    const data: CellValue[][] = [];
    data.push(['NCP Eagle-Eye Report']);
    data.push([`Generated at: ${format(new Date(filteredReport.generatedAt), 'dd MMM yyyy, hh:mm a')}`]);
    data.push([`Academic Year: ${selectedYear}`]);
    data.push([]);
    data.push([
      'Academic Year',
      'Class',
      'Student Name',
      'Admission No.',
      'Net Fee',
      'Paid',
      'Outstanding',
      'Status',
    ]);

    for (const group of filteredReport.byClass) {
      for (const s of group.students) {
        const status =
          s.outstanding <= 0 ? 'Cleared' : s.outstanding > s.netFee * 0.5 ? 'High Due' : 'Partial';
        data.push([
          group.academicYear,
          group.className,
          s.name,
          s.admissionNumber,
          s.netFee,
          s.paid,
          s.outstanding,
          status,
        ]);
      }
    }

    data.push([]);
    data.push(['Institution Totals']);
    data.push(['Total Enrolled', filteredReport.institution.totalEnrolled]);
    data.push(['Total Fees', filteredReport.institution.totalFees]);
    data.push(['Total Collected', filteredReport.institution.totalCollected]);
    data.push(['Total Outstanding', filteredReport.institution.totalOutstanding]);

    const worksheet = XLSX.utils.aoa_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Eagle-Eye');

    worksheet['!cols'] = [
      { wch: 15 },
      { wch: 25 },
      { wch: 25 },
      { wch: 15 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 15 },
    ];

    XLSX.writeFile(workbook, `NCP_EagleEye_${selectedYear}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
  }, [filteredReport, selectedYear]);

  const handleDownloadPdf = useCallback(async () => {
    try {
      await downloadElementAsPdf(
        'eagle-eye-report',
        `NCP_EagleEye_${selectedYear}_${format(new Date(), 'yyyy-MM-dd')}.pdf`
      );
      toast.success('PDF downloaded successfully');
    } catch {
      toast.error('Failed to generate PDF');
    }
  }, [selectedYear]);

  useEffect(() => {
    setTopBar({
      title: 'Eagle Eye',
      subtitle: 'Complete institutional overview — enrollments, class breakdown, and dues tracking',
      actions: canView ? (
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <M3Button
            variant="outlined"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </M3Button>
          <M3Button
            variant="outlined"
            size="sm"
            onClick={handleDownloadPdf}
            disabled={!report}
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">PDF</span>
          </M3Button>
          <M3Button
            variant="tonal"
            size="sm"
            onClick={downloadExcel}
            disabled={!report}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Excel</span>
          </M3Button>
          <M3Button
            variant="filled"
            size="sm"
            onClick={() => sendMutation.mutate()}
            disabled={sendMutation.isPending}
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sendMutation.isPending ? 'Sending...' : 'Send Report'}</span>
          </M3Button>
        </div>
      ) : undefined,
    });
  }, [setTopBar, canView, refetch, isFetching, handleDownloadPdf, downloadExcel, report, sendMutation]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  if (!canView) {
    return (
      <M3Card variant="outlined" className="p-8 text-center text-sm text-on-surface-variant">
        You do not have permission to view this report.
      </M3Card>
    );
  }

  const overallRate = filteredReport
    ? pct(filteredReport.institution.totalCollected, filteredReport.institution.totalFees)
    : 0;

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <M3Card variant="outlined" className="p-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter students across all classes..."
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

          <div className="flex items-center justify-between sm:justify-end gap-3">
            <label className="inline-flex items-center gap-2 h-10 px-3.5 rounded-full bg-surface-container border border-outline-variant/60 text-xs font-medium text-on-surface cursor-pointer">
              <Filter className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="bg-transparent text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
              >
                <option value="All">All Years</option>
                {report?.availableAcademicYears?.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>

            {filteredReport && (
              <span className="text-[11px] text-on-surface-variant hidden lg:inline">
                Updated {format(new Date(filteredReport.generatedAt), 'dd MMM, hh:mm a')}
              </span>
            )}
          </div>
        </div>
      </M3Card>

      {isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-24 rounded-2xl bg-surface-container animate-pulse" />
            ))}
          </div>
          <div className="h-64 rounded-2xl bg-surface-container animate-pulse" />
        </div>
      ) : !filteredReport ? (
        <M3Card variant="outlined" className="p-8 text-center text-sm text-on-surface-variant">
          No institutional analytics available.
        </M3Card>
      ) : (
        <div id="eagle-eye-report" className="space-y-4">
          {/* Google Segmented Console Switcher: Active Accounts vs Closed Sessions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex p-1 rounded-2xl bg-surface-container border border-outline-variant/50 gap-1">
              <button
                type="button"
                onClick={() => setAccountsTab('active')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  accountsTab === 'active'
                    ? 'bg-surface-container-lowest text-primary shadow-2xs ring-1 ring-outline-variant/60'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>In accounts ({filteredReport.byClass.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setAccountsTab('closed')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  accountsTab === 'closed'
                    ? 'bg-surface-container-lowest text-primary shadow-2xs ring-1 ring-outline-variant/60'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Closed sessions ({filteredReport.closedExpiredPrograms?.length ?? 0})</span>
              </button>
            </div>

            {(filteredReport.institution.expiredPendingClearanceCount ?? 0) > 0 && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-warning-container text-on-warning-container border border-warning/25 text-xs font-medium">
                <Clock className="w-3.5 h-3.5 text-warning shrink-0" />
                <span>
                  {filteredReport.institution.expiredPendingClearanceCount} expired program
                  {filteredReport.institution.expiredPendingClearanceCount !== 1 ? 's' : ''} held in accounts (pending closure reason)
                </span>
              </div>
            )}
          </div>

          {accountsTab === 'closed' ? (
            <M3Card variant="elevated" className="overflow-hidden">
              <div className="px-5 py-4 border-b border-outline-variant/50">
                <h3 className="text-sm font-semibold text-on-surface">
                  Closed Expired Sessions
                </h3>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Programs removed from active accounts once expired and either fully paid or settled with student-level reasons.
                </p>
              </div>
              {(filteredReport.closedExpiredPrograms?.length ?? 0) === 0 ? (
                <div className="p-8 text-center text-xs text-on-surface-variant">
                  No expired sessions have been closed from accounts yet.
                </div>
              ) : (
                <div className="divide-y divide-outline-variant/45">
                  {filteredReport.closedExpiredPrograms!.map((item) => (
                    <div
                      key={item.classId}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-surface-container-low/50 transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-on-surface">
                            {item.className}
                          </span>
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                              item.status === 'EXPIRED_SETTLED'
                                ? 'bg-primary-container/75 text-on-primary-container'
                                : 'bg-secondary-container text-on-secondary-container'
                            }`}
                          >
                            {item.status === 'EXPIRED_SETTLED'
                              ? 'All fees cleared'
                              : `${item.settledUnpaidStudents} unpaid · Reason assigned`}
                          </span>
                        </div>
                        <div className="text-xs text-on-surface-variant">
                          {item.academicYear} · Ended {formatProgramDate(item.expiresAt)} · {item.paidStudents}/{item.totalStudents} paid
                        </div>
                        {item.closureNote && (
                          <div className="text-[11px] text-on-surface-variant">
                            Note: {item.closureNote}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <div className="text-right text-xs">
                          <div className="text-on-surface-variant">
                            Excluded collected:{' '}
                            <strong className="text-on-surface tabular-nums">
                              {formatCurrency(item.historicalCollected)}
                            </strong>
                          </div>
                          {item.historicalUnpaid > 0 && (
                            <div className="text-on-surface-variant">
                              Student ledgers unpaid:{' '}
                              <strong className="text-on-surface tabular-nums">
                                {formatCurrency(item.historicalUnpaid)}
                              </strong>
                            </div>
                          )}
                        </div>
                        {canUpdateClass && item.status === 'EXPIRED_CLOSED_WITH_REASON' && (
                          <M3Button
                            type="button"
                            variant="tonal"
                            size="sm"
                            onClick={() => setSettlingClassId(item.classId)}
                          >
                            Reasons
                          </M3Button>
                        )}
                        <M3Button
                          type="button"
                          variant="outlined"
                          size="sm"
                          onClick={() => navigate(`/classes/${item.classId}/students`)}
                        >
                          <span>Roster</span>
                          <ExternalLink className="w-3 h-3" />
                        </M3Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </M3Card>
          ) : (
            <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <M3MetricCard
              label="Total Enrolled"
              value={filteredReport.institution.totalEnrolled.toLocaleString('en-IN')}
              caption="Active placements"
              icon={Users}
              tone="neutral"
            />
            <M3MetricCard
              label="Total Net Fees"
              value={formatCurrency(filteredReport.institution.totalFees)}
              caption="After concessions"
              icon={IndianRupee}
              tone="neutral"
            />
            <M3MetricCard
              label="Total Collected"
              value={formatCurrency(filteredReport.institution.totalCollected)}
              caption={`${overallRate}% of net fees`}
              icon={TrendingUp}
              tone="primary"
            />
            <M3MetricCard
              label="Total Outstanding"
              value={formatCurrency(filteredReport.institution.totalOutstanding)}
              caption={`${pct(filteredReport.institution.totalOutstanding, filteredReport.institution.totalFees)}% pending`}
              icon={AlertTriangle}
              tone="danger"
            />
          </div>

          {/* Collection Progress Track */}
          <M3Card variant="elevated" className="p-4 sm:p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                Overall Collection Progress
              </span>
              <span className="text-base font-bold text-primary tabular-nums">{overallRate}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-surface-container-high overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all duration-500"
                style={{ width: `${Math.min(100, overallRate)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-on-surface-variant tabular-nums">
              <span>Collected: {formatCurrency(filteredReport.institution.totalCollected)}</span>
              <span>Remaining: {formatCurrency(filteredReport.institution.totalOutstanding)}</span>
            </div>
          </M3Card>

          {/* Financial Analytics Charts */}
          <M3Card variant="elevated" className="p-5 space-y-4">
            <h3 className="text-sm font-bold text-on-surface">Financial Analytics</h3>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-8 h-[280px]">
                <div className="text-xs font-semibold text-on-surface-variant text-center mb-2">
                  Collection by Class
                </div>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barChartData} margin={{ top: 5, right: 16, left: 8, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-outline-variant, #e2e8f0)" />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: 'var(--color-on-surface-variant, #64748b)' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      tickFormatter={(val) => `₹${Math.round(Number(val) / 1000)}k`}
                      tick={{ fontSize: 10, fill: 'var(--color-on-surface-variant, #64748b)' }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      formatter={(value) => formatCurrency(Number(value ?? 0))}
                      contentStyle={{
                        backgroundColor: 'var(--color-surface-container-lowest, #fff)',
                        borderColor: 'var(--color-outline-variant, #cbd5e1)',
                        borderRadius: 12,
                        fontSize: '0.75rem',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
                    <Bar dataKey="Collected" stackId="a" fill="#0B57D0" radius={[0, 0, 4, 4]} maxBarSize={38} />
                    <Bar dataKey="Outstanding" stackId="a" fill="#B3261E" radius={[4, 4, 0, 0]} maxBarSize={38} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="lg:col-span-4 h-[280px] flex flex-col items-center">
                <div className="text-xs font-semibold text-on-surface-variant text-center mb-2">
                  Fee Distribution
                </div>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieChartData}
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={82}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {pieChartData.map((entry, idx) => (
                        <Cell key={`cell-${idx}`} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => formatCurrency(Number(value ?? 0))}
                      contentStyle={{
                        backgroundColor: 'var(--color-surface-container-lowest, #fff)',
                        borderColor: 'var(--color-outline-variant, #cbd5e1)',
                        borderRadius: 12,
                        fontSize: '0.75rem',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </M3Card>

          {/* Two-Column Summary: At Risk + Class Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* At-Risk Students */}
            <M3Card variant="elevated" className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-outline-variant/50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-on-surface">
                  <AlertTriangle className="w-4 h-4 text-error" />
                  <span>At-Risk Balances</span>
                </div>
                <span className="text-[11px] font-medium text-on-surface-variant">Top 10 Pending</span>
              </div>

              {filteredReport.atRisk.length === 0 ? (
                <div className="p-8 text-center text-xs text-on-surface-variant">
                  No outstanding dues across this selection.
                </div>
              ) : (
                <div className="divide-y divide-outline-variant/45">
                  {filteredReport.atRisk.map((s, idx) => (
                    <div
                      key={`${s.admissionNumber}-${idx}`}
                      className="px-4 py-3 flex items-center gap-3 hover:bg-surface-container-low/60"
                    >
                      <span
                        className={`w-6 h-6 rounded-full text-[11px] font-bold inline-flex items-center justify-center shrink-0 ${
                          idx < 3
                            ? 'bg-error-container text-on-error-container'
                            : 'bg-surface-container text-on-surface-variant'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-on-surface truncate">{s.name}</div>
                        <div className="text-[11px] text-on-surface-variant truncate">
                          <span className="font-mono">{s.admissionNumber}</span> · {s.className} ·{' '}
                          {s.academicYear}
                        </div>
                      </div>
                      <div className="text-xs font-bold text-error tabular-nums shrink-0">
                        {formatCurrency(s.outstanding)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </M3Card>

            {/* Class Summary */}
            <M3Card variant="elevated" className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-outline-variant/50 flex items-center gap-2 text-sm font-bold text-on-surface">
                <TrendingUp className="w-4 h-4 text-primary" />
                <span>Class Summary</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-outline-variant/55 bg-surface-container-low/80 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                      <th className="py-2.5 px-4">Year</th>
                      <th className="py-2.5 px-3">Class</th>
                      <th className="py-2.5 px-3 text-right">Stds</th>
                      <th className="py-2.5 px-3 text-right">Collected</th>
                      <th className="py-2.5 px-4 text-right">%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/45 text-xs">
                    {filteredReport.byClass.map((g, idx) => {
                      const p = pct(g.collected, g.totalFees);
                      return (
                        <tr key={`${g.className}-${g.academicYear}-${idx}`} className="hover:bg-surface-container-low/60">
                          <td className="py-2.5 px-4 text-on-surface-variant font-medium">
                            {g.academicYear}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-on-surface">{g.className}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-on-surface-variant">
                            {g.enrolled}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-primary">
                            {formatCurrency(g.collected)}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                                p >= 80
                                  ? 'bg-tertiary-container text-on-tertiary-container'
                                  : p >= 50
                                  ? 'bg-secondary-container text-on-secondary-container'
                                  : 'bg-error-container text-on-error-container'
                              }`}
                            >
                              {p}%
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </M3Card>
          </div>

          {/* Class-wise Drill-Down Accordions */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2 text-sm font-bold text-on-surface">
                <Users className="w-4 h-4 text-on-surface-variant" />
                <span>Class-wise Student Breakdown</span>
              </div>
              <span className="text-xs text-on-surface-variant">Tap a class to expand</span>
            </div>

            <div className="space-y-2.5">
              {filteredReport.byClass.map((group) => (
                <ClassSection
                  key={group.classId}
                  group={group}
                  search={search}
                  canUpdateClass={canUpdateClass}
                  onSettleClick={(cid) => setSettlingClassId(cid)}
                />
              ))}
            </div>
          </div>
            </>
          )}
        </div>
      )}

      <SettleRemainingModal
        open={Boolean(settlingClassId)}
        onClose={() => setSettlingClassId(null)}
        classId={settlingClassId}
      />
    </div>
  );
}
