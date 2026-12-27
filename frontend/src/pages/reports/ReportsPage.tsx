import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  BarChart3,
  Calendar,
  FileSpreadsheet,
  GraduationCap,
  IndianRupee,
  Mail,
  Printer,
  Receipt,
  Search,
  Send,
  Tag,
  TrendingUp,
  X,
} from 'lucide-react';
import { M3Button, M3Card, M3Chip, M3MetricCard } from '../../components/m3/M3Components';
import { TruncatedText } from '../../components/ui/TruncatedText';
import { useTopBarStore } from '../../store/topBarStore';
import { usePermission } from '../../hooks/usePermission';
import { useDebounce } from '../../hooks/useDebounce';
import { reportService } from '../../api/services/report.service';
import { enrollmentService } from '../../api/services/enrollment.service';
import { studentsService } from '../../api/services/students.service';
import apiClient from '../../api/client';
import { formatCurrency } from '../../utils/currency';
import { downloadElementAsPdf } from '../../utils/reportPdf';
import type { ApiResponse, DailyReport, LedgerEntry, Student } from '../../types';

interface DailyReportActivityRow {
  name: string;
  admissionNumber: string;
  deposited: number;
  totalPaid: number;
  left: number;
  collectedBy: string;
  paymentMode?: string;
  enrollmentClass?: string;
}

type ExtendedDailyReport = Omit<DailyReport, 'newAdmissions' | 'existingStudentsActivity'> & {
  newAdmissions: {
    total: number;
    students: DailyReportActivityRow[];
  };
  existingStudentsActivity: DailyReportActivityRow[];
};

const M3_CALENDAR_STYLES = `
.m3-rdp .react-datepicker {
  font-family: var(--font-sans, inherit);
  border: 1px solid var(--color-outline-variant, #c4c7c5);
  border-radius: 20px;
  background: var(--color-surface-container-lowest, #ffffff);
  color: var(--color-on-surface, #1f1f1f);
  overflow: hidden;
  width: 100%;
  min-width: 280px;
}
.m3-rdp .react-datepicker__month-container {
  width: 100%;
}
.m3-rdp .react-datepicker__header {
  background: var(--color-surface-container-low, #f8f9fa);
  border-bottom: 1px solid var(--color-outline-variant, #c4c7c5);
  padding: 14px 12px 10px;
  border-radius: 0;
}
.m3-rdp .react-datepicker__current-month {
  font-size: 0.875rem;
  font-weight: 700;
  color: var(--color-on-surface, #1f1f1f);
  margin-bottom: 8px;
}
.m3-rdp .react-datepicker__day-name {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--color-on-surface-variant, #444746);
  width: 38px;
  line-height: 2;
}
.m3-rdp .react-datepicker__day {
  width: 38px;
  height: 38px;
  line-height: 38px;
  border-radius: 9999px;
  font-size: 0.8125rem;
  color: var(--color-on-surface, #1f1f1f);
  transition: background 0.15s, color 0.15s;
  margin: 1px;
}
.m3-rdp .react-datepicker__day:hover:not(.react-datepicker__day--disabled) {
  background: var(--color-surface-container-high, #e9eef6) !important;
  border-radius: 9999px;
}
.m3-rdp .react-datepicker__day--selected,
.m3-rdp .react-datepicker__day--range-start,
.m3-rdp .react-datepicker__day--range-end {
  background: var(--color-primary, #0b57d0) !important;
  color: var(--color-on-primary, #ffffff) !important;
  border-radius: 9999px !important;
  font-weight: 700;
}
.m3-rdp .react-datepicker__day--in-range {
  background: var(--color-primary-container, #d3e3fd) !important;
  color: var(--color-on-primary-container, #041e49) !important;
  border-radius: 0 !important;
}
.m3-rdp .react-datepicker__day--in-selecting-range {
  background: var(--color-primary-container, #d3e3fd) !important;
  opacity: 0.65;
}
.m3-rdp .react-datepicker__day--keyboard-selected {
  background: var(--color-primary-container, #d3e3fd) !important;
  color: var(--color-on-primary-container, #041e49) !important;
}
.m3-rdp .react-datepicker__day--disabled {
  color: var(--color-on-surface-variant, #94a3b8);
  opacity: 0.4;
  cursor: not-allowed;
}
.m3-rdp .react-datepicker__day--highlighted-payment {
  background: var(--color-tertiary-container, #c4eed0);
  color: var(--color-on-tertiary-container, #072711);
  font-weight: 700;
  position: relative;
}
.m3-rdp .react-datepicker__day--highlighted-payment::after {
  content: '';
  position: absolute;
  bottom: 4px;
  left: 50%;
  transform: translateX(-50%);
  width: 4px;
  height: 4px;
  border-radius: 9999px;
  background: var(--color-tertiary, #146c2e);
}
.m3-rdp .react-datepicker__navigation--previous,
.m3-rdp .react-datepicker__navigation--next {
  top: 14px;
}
.m3-rdp .react-datepicker__navigation-icon::before {
  border-color: var(--color-primary, #0b57d0);
}
.m3-rdp .react-datepicker__month {
  padding: 8px;
  margin: 0;
}
`;

function injectCalendarStyles() {
  let styleEl = document.getElementById('m3-rdp-styles') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'm3-rdp-styles';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = M3_CALENDAR_STYLES;
}
injectCalendarStyles();

function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err) {
    const resp = (err as { response?: { data?: { error?: string; message?: string } } }).response;
    if (resp?.data?.error) return resp.data.error;
    if (resp?.data?.message) return resp.data.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function ReportsPage() {
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const [activeTab, setActiveTab] = useState<'daily' | 'ledger'>('daily');
  const today = useMemo(() => new Date(), []);

  const [startDate, setStartDate] = useState<Date>(() => new Date());
  const [endDate, setEndDate] = useState<Date | null>(() => new Date());
  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });

  const [lookupId, setLookupId] = useState('');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const dLedgerSearch = useDebounce(ledgerSearch, 300);
  const [autoSendOverride, setAutoSendOverride] = useState<boolean | null>(null);

  const canViewReport = usePermission('VIEW_REPORT');

  const { data: ledgerStudentsRes, isFetching: ledgerSearching } = useQuery({
    queryKey: ['report-ledger-student-search', dLedgerSearch],
    queryFn: () => studentsService.list({ search: dLedgerSearch, limit: 5 }),
    enabled: dLedgerSearch.length >= 2 && activeTab === 'ledger',
  });
  const ledgerStudents: Student[] = ledgerStudentsRes?.data?.data?.students ?? [];

  const { data: paymentDatesRes } = useQuery({
    queryKey: ['payment-dates', calendarMonth.year, calendarMonth.month],
    queryFn: () =>
      apiClient.get<ApiResponse<{ dates: string[] }>>(
        `/reports/payment-dates?year=${calendarMonth.year}&month=${calendarMonth.month}`
      ),
    enabled: canViewReport,
    staleTime: 5 * 60 * 1000,
  });

  const highlightedDates = useMemo(() => {
    const rawDates = paymentDatesRes?.data?.data?.dates ?? [];
    return rawDates.map((d) => new Date(`${d}T00:00:00`));
  }, [paymentDatesRes?.data?.data?.dates]);

  const selectedDateStr = format(startDate, 'yyyy-MM-dd');
  const endDateStr = endDate ? format(endDate, 'yyyy-MM-dd') : selectedDateStr;

  const { data: dailyRes, isLoading: dLoading } = useQuery({
    queryKey: ['report-daily', selectedDateStr, endDateStr],
    queryFn: () =>
      reportService.daily(
        selectedDateStr,
        endDateStr !== selectedDateStr ? endDateStr : undefined
      ),
    enabled: activeTab === 'daily' && canViewReport,
  });

  const { data: ledgerRes, isLoading: lLoading } = useQuery({
    queryKey: ['report-ledger', lookupId],
    queryFn: () => enrollmentService.getLedger(lookupId),
    enabled: Boolean(lookupId) && activeTab === 'ledger',
  });

  const { data: autoSendRes } = useQuery({
    queryKey: ['setting', 'DAILY_REPORT_AUTO_SEND'],
    queryFn: () => apiClient.get<ApiResponse<{ value: string | boolean }>>('/settings/DAILY_REPORT_AUTO_SEND'),
  });
  const remoteAutoSendVal = autoSendRes?.data?.data?.value;
  const autoSendEnabled = autoSendOverride ?? (remoteAutoSendVal === 'true' || remoteAutoSendVal === true);

  const toggleAutoSend = useMutation({
    mutationFn: (val: boolean) =>
      apiClient.post('/settings', { key: 'DAILY_REPORT_AUTO_SEND', value: String(val) }),
    onSuccess: (_, val) => {
      setAutoSendOverride(val);
      toast.success(`Scheduled daily report ${val ? 'enabled' : 'disabled'}`);
    },
    onError: () => toast.error('Failed to update auto-send setting'),
  });

  const sendNowMutation = useMutation({
    mutationFn: () => apiClient.post('/reports/send-now'),
    onSuccess: () => toast.success('Daily report sent successfully'),
    onError: (err: unknown) => toast.error(getApiErrorMessage(err, 'Failed to send report')),
  });

  const daily = dailyRes?.data?.data as ExtendedDailyReport | undefined;
  const ledgerData = ledgerRes?.data?.data as
    | { ledger: LedgerEntry[]; outstandingBalance: number }
    | undefined;

  const newAdmissionsDeposited =
    daily?.newAdmissions?.students?.reduce((sum, s) => sum + s.deposited, 0) ?? 0;
  const newAdmissionsBalance =
    daily?.newAdmissions?.students?.reduce((sum, s) => sum + s.left, 0) ?? 0;
  const installmentsDeposited =
    daily?.existingStudentsActivity?.reduce((sum, s) => sum + s.deposited, 0) ?? 0;
  const installmentsBalance =
    daily?.existingStudentsActivity?.reduce((sum, s) => sum + s.left, 0) ?? 0;

  const downloadExcel = useCallback(() => {
    if (!daily) return;

    type CellValue = string | number;
    const rows: CellValue[][] = [];
    rows.push(['NCP Daily Collection Report']);
    rows.push([`Period: ${daily.date}`]);
    rows.push([]);

    if (daily.newAdmissions?.students?.length > 0) {
      rows.push(['New Admissions Today']);
      rows.push([
        'Name',
        'Enrollment',
        'Adm. No.',
        'Deposited',
        'Total Paid',
        'Balance',
        'Payment Via',
        'Collected By',
      ]);
      daily.newAdmissions.students.forEach((s) => {
        rows.push([
          s.name,
          s.enrollmentClass || 'N/A',
          s.admissionNumber,
          s.deposited,
          s.totalPaid,
          s.left,
          s.paymentMode || 'N/A',
          s.collectedBy,
        ]);
      });
      rows.push([]);
    }

    if (daily.existingStudentsActivity?.length > 0) {
      rows.push(['Installment Payments']);
      rows.push([
        'Name',
        'Enrollment',
        'Adm. No.',
        'Paid Today',
        'Total Paid',
        'Balance',
        'Payment Via',
        'Collected By',
      ]);
      daily.existingStudentsActivity.forEach((s) => {
        rows.push([
          s.name,
          s.enrollmentClass || 'N/A',
          s.admissionNumber,
          s.deposited,
          s.totalPaid,
          s.left,
          s.paymentMode || 'N/A',
          s.collectedBy,
        ]);
      });
      rows.push([]);
    }

    rows.push(['Financial Summary']);
    rows.push(['Total Collected', daily.totalCollected]);
    rows.push(['Net Receipts', daily.netReceipts]);
    rows.push(['Concessions', daily.totalConcessions]);
    rows.push(['Cancellations', daily.totalCancellations]);
    rows.push(['CP Share (35%)', daily.ncpShare]);

    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Daily Report');

    worksheet['!cols'] = [
      { wch: 25 },
      { wch: 15 },
      { wch: 15 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 15 },
      { wch: 20 },
    ];

    XLSX.writeFile(workbook, `NCP_DailyReport_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
  }, [daily]);

  const handleDownloadPdf = useCallback(async () => {
    try {
      await downloadElementAsPdf(
        'daily-report-content',
        `NCP_DailyReport_${format(new Date(), 'yyyy-MM-dd')}.pdf`
      );
      toast.success('PDF downloaded successfully');
    } catch {
      toast.error('Failed to generate PDF');
    }
  }, []);

  const onCalendarMonthChange = useCallback((date: Date) => {
    setCalendarMonth({ year: date.getFullYear(), month: date.getMonth() + 1 });
  }, []);

  const handleDateRangeChange = (dates: [Date | null, Date | null]) => {
    const [start, end] = dates;
    if (start) setStartDate(start);
    setEndDate(end);
  };

  const applyQuickRange = (days: number | 'month') => {
    const now = new Date();
    if (days === 'month') {
      setStartDate(new Date(now.getFullYear(), now.getMonth(), 1));
      setEndDate(now);
    } else if (days === 0) {
      setStartDate(now);
      setEndDate(now);
    } else {
      const from = new Date(now);
      from.setDate(now.getDate() - days);
      setStartDate(from);
      setEndDate(now);
    }
  };

  useEffect(() => {
    setTopBar({
      title: 'Financial Reports',
      subtitle:
        activeTab === 'daily'
          ? 'Daily collections, concessions, scheduled dispatch, and CP share'
          : 'Quick enrollment statement lookup across academic sessions',
      actions:
        activeTab === 'daily' ? (
          <div className="flex items-center gap-2">
            <M3Button
              variant="outlined"
              size="sm"
              onClick={handleDownloadPdf}
              disabled={!daily || dLoading}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>PDF</span>
            </M3Button>
            <M3Button
              variant="tonal"
              size="sm"
              onClick={downloadExcel}
              disabled={!daily || dLoading}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </M3Button>
          </div>
        ) : undefined,
    });
  }, [setTopBar, activeTab, daily, dLoading, handleDownloadPdf, downloadExcel]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  const renderActivitySection = (
    title: string,
    rows: DailyReportActivityRow[],
    depositedLabel: string,
    icon: React.ReactNode
  ) => (
    <M3Card variant="elevated" className="overflow-hidden">
      <div className="px-5 py-3.5 border-b border-outline-variant/50 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-on-surface">
          {icon}
          <span>{title}</span>
        </div>
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-surface-container text-xs font-semibold text-on-surface-variant">
          {rows.length} student{rows.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-outline-variant/60 bg-surface-container-low/80 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
              <th className="py-3 px-4">Student</th>
              <th className="py-3 px-3">Class / Program</th>
              <th className="py-3 px-3 text-right">{depositedLabel}</th>
              <th className="py-3 px-3 text-right">Total Paid</th>
              <th className="py-3 px-3 text-right">Balance</th>
              <th className="py-3 px-3">Mode</th>
              <th className="py-3 px-4">Collected By</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/45 text-xs">
            {rows.map((s, idx) => (
              <tr key={`${s.admissionNumber}-${idx}`} className="hover:bg-surface-container-low/70 transition-colors">
                <td className="py-3 px-4 max-w-[190px]">
                  <div className="font-semibold text-on-surface">
                    <TruncatedText text={s.name} maxWidth="170px" modalTitle="Student Name" />
                  </div>
                  <div className="text-[11px] font-mono text-on-surface-variant">
                    {s.admissionNumber}
                  </div>
                </td>
                <td className="py-3 px-3 font-medium text-on-surface-variant">
                  {s.enrollmentClass || 'N/A'}
                </td>
                <td className="py-3 px-3 text-right font-bold text-tertiary tabular-nums whitespace-nowrap">
                  {formatCurrency(s.deposited)}
                </td>
                <td className="py-3 px-3 text-right font-semibold text-on-surface tabular-nums whitespace-nowrap">
                  {formatCurrency(s.totalPaid)}
                </td>
                <td
                  className={`py-3 px-3 text-right font-bold tabular-nums whitespace-nowrap ${
                    s.left > 0 ? 'text-error' : 'text-tertiary'
                  }`}
                >
                  {formatCurrency(s.left)}
                </td>
                <td className="py-3 px-3">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-container border border-outline-variant/60 text-[10px] font-semibold text-on-surface-variant">
                    {s.paymentMode || 'N/A'}
                  </span>
                </td>
                <td className="py-3 px-4 font-semibold text-primary whitespace-nowrap">
                  {s.collectedBy}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden divide-y divide-outline-variant/50">
        {rows.map((s, idx) => (
          <div key={`${s.admissionNumber}-${idx}`} className="p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-on-surface truncate">{s.name}</div>
                <div className="text-[11px] font-mono text-on-surface-variant">
                  {s.admissionNumber} · {s.enrollmentClass || 'N/A'}
                </div>
              </div>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-container border border-outline-variant/60 text-[10px] font-semibold text-on-surface-variant shrink-0">
                {s.paymentMode || 'N/A'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-xl bg-surface-container-low p-2.5 text-center">
              <div>
                <div className="text-[10px] uppercase text-on-surface-variant">{depositedLabel}</div>
                <div className="text-xs font-bold text-tertiary tabular-nums mt-0.5">
                  {formatCurrency(s.deposited)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-on-surface-variant">Total Paid</div>
                <div className="text-xs font-bold text-on-surface tabular-nums mt-0.5">
                  {formatCurrency(s.totalPaid)}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-on-surface-variant">Balance</div>
                <div
                  className={`text-xs font-bold tabular-nums mt-0.5 ${
                    s.left > 0 ? 'text-error' : 'text-tertiary'
                  }`}
                >
                  {formatCurrency(s.left)}
                </div>
              </div>
            </div>

            <div className="text-[11px] text-on-surface-variant flex justify-between">
              <span>Collected By</span>
              <strong className="text-primary">{s.collectedBy}</strong>
            </div>
          </div>
        ))}
      </div>
    </M3Card>
  );

  return (
    <div className="space-y-4">
      {/* M3 Segmented Mode Switcher */}
      <div className="inline-flex p-1 rounded-2xl bg-surface-container border border-outline-variant/50 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('daily')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
            activeTab === 'daily'
              ? 'bg-surface-container-lowest text-primary shadow-2xs ring-1 ring-outline-variant/60'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Daily Collection</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ledger')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
            activeTab === 'ledger'
              ? 'bg-surface-container-lowest text-primary shadow-2xs ring-1 ring-outline-variant/60'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          <span>Enrollment Ledger</span>
        </button>
      </div>

      {/* DAILY COLLECTION TAB */}
      {activeTab === 'daily' && (
        <div id="daily-report-content" className="space-y-4">
          {/* Calendar + Controls Row */}
          <M3Card variant="elevated" className="p-4 sm:p-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Calendar Column */}
              <div className="lg:col-span-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-primary" />
                    <span>Select Date or Range</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-on-surface-variant">
                    <span className="w-2 h-2 rounded-full bg-tertiary inline-block" />
                    Days with payments
                  </span>
                </div>

                <div className="m3-rdp">
                  <DatePicker
                    selected={startDate}
                    onChange={handleDateRangeChange}
                    startDate={startDate}
                    endDate={endDate}
                    selectsRange
                    inline
                    maxDate={today}
                    onMonthChange={onCalendarMonthChange}
                    highlightDates={[
                      { 'react-datepicker__day--highlighted-payment': highlightedDates },
                    ]}
                  />
                </div>
              </div>

              {/* Controls & Dispatch Column */}
              <div className="lg:col-span-7 space-y-4">
                <div className="p-4 rounded-2xl bg-primary-container/40 border border-primary/20 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-on-primary-container/75">
                        Selected Period
                      </div>
                      <div className="text-base font-bold text-primary mt-0.5">
                        {format(startDate, 'dd MMM yyyy')}
                        {endDate && endDate.toDateString() !== startDate.toDateString()
                          ? ` → ${format(endDate, 'dd MMM yyyy')}`
                          : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <M3Chip
                      selected={
                        selectedDateStr === format(today, 'yyyy-MM-dd') &&
                        endDateStr === selectedDateStr
                      }
                      onClick={() => applyQuickRange(0)}
                    >
                      Today
                    </M3Chip>
                    <M3Chip onClick={() => applyQuickRange(6)}>Last 7 Days</M3Chip>
                    <M3Chip onClick={() => applyQuickRange('month')}>This Month</M3Chip>
                  </div>
                </div>

                {/* Automated Report Dispatch */}
                <M3Card variant="outlined" className="p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-on-surface">
                      <Mail className="w-4 h-4 text-primary" />
                      <span>Report Dispatch</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface-container-low">
                    <div>
                      <div className="text-xs font-semibold text-on-surface">
                        Auto-send at 7:00 PM
                      </div>
                      <div className="text-[11px] text-on-surface-variant">
                        Daily automated summary cron (19:00)
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoSendEnabled}
                      aria-label="Toggle daily auto-send report"
                      onClick={() => toggleAutoSend.mutate(!autoSendEnabled)}
                      className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                        autoSendEnabled ? 'bg-primary' : 'bg-surface-container-highest border border-outline-variant'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-surface-container-lowest shadow-xs transition-transform ${
                          autoSendEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <M3Button
                    variant="tonal"
                    size="md"
                    fullWidth
                    disabled={sendNowMutation.isPending}
                    onClick={() => sendNowMutation.mutate()}
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sendNowMutation.isPending ? 'Sending Report...' : 'Send Report Now'}</span>
                  </M3Button>
                </M3Card>
              </div>
            </div>
          </M3Card>

          {/* Daily Financial KPIs & Activity Tables */}
          {dLoading ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-24 rounded-2xl bg-surface-container animate-pulse" />
              ))}
            </div>
          ) : !canViewReport ? (
            <M3Card variant="outlined" className="p-8 text-center text-sm text-on-surface-variant">
              You do not have permission to view financial reports.
            </M3Card>
          ) : daily ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <M3MetricCard
                  label="Total Collected"
                  value={formatCurrency(daily.totalCollected)}
                  caption="Gross receipts in period"
                  icon={IndianRupee}
                  tone="primary"
                />
                <M3MetricCard
                  label="Net Receipts"
                  value={formatCurrency(daily.netReceipts)}
                  caption="After cancellations"
                  icon={TrendingUp}
                  tone="neutral"
                />
                <M3MetricCard
                  label="Concessions"
                  value={formatCurrency(daily.totalConcessions)}
                  caption="Fee waivers applied"
                  icon={Tag}
                  tone="neutral"
                />
                <M3MetricCard
                  label="Cancellations"
                  value={formatCurrency(daily.totalCancellations)}
                  caption="Reversed receipts"
                  icon={AlertCircle}
                  tone="danger"
                />
              </div>

              {daily.newAdmissions?.students?.length > 0 &&
                renderActivitySection(
                  `New Admissions (${daily.newAdmissions.total})`,
                  daily.newAdmissions.students,
                  'Deposited',
                  <GraduationCap className="w-4 h-4 text-primary" />
                )}

              {daily.existingStudentsActivity?.length > 0 &&
                renderActivitySection(
                  `Installment Payments (${daily.existingStudentsActivity.length})`,
                  daily.existingStudentsActivity,
                  'Paid',
                  <Receipt className="w-4 h-4 text-primary" />
                )}

              {/* Period Totals + CP Share Card */}
              <M3Card variant="elevated" className="p-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                      Report Summary
                    </div>
                    <div className="text-base font-bold text-on-surface mt-0.5">{daily.date}</div>
                    <div className="text-xs text-on-surface-variant mt-0.5">
                      Total Ledger Entries: <strong className="text-on-surface">{daily.entryCount}</strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                    <div className="pr-4 sm:pr-6 border-r border-outline-variant/60">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                        Admissions
                      </div>
                      <div className="flex gap-4 mt-1">
                        <div>
                          <div className="text-[10px] text-on-surface-variant">Deposited</div>
                          <div className="text-sm font-bold text-tertiary tabular-nums">
                            {formatCurrency(newAdmissionsDeposited)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-on-surface-variant">Balance</div>
                          <div className="text-sm font-bold text-error tabular-nums">
                            {formatCurrency(newAdmissionsBalance)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="pr-4 sm:pr-6 border-r border-outline-variant/60">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                        Installments
                      </div>
                      <div className="flex gap-4 mt-1">
                        <div>
                          <div className="text-[10px] text-on-surface-variant">Deposited</div>
                          <div className="text-sm font-bold text-tertiary tabular-nums">
                            {formatCurrency(installmentsDeposited)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-on-surface-variant">Balance</div>
                          <div className="text-sm font-bold text-error tabular-nums">
                            {formatCurrency(installmentsBalance)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="px-5 py-3.5 rounded-2xl bg-primary text-on-primary shadow-sm">
                      <div className="text-[11px] font-semibold uppercase tracking-wider opacity-85">
                        CP Share (35%)
                      </div>
                      <div className="text-xl font-bold tabular-nums mt-0.5">
                        {formatCurrency(daily.ncpShare)}
                      </div>
                      <div className="text-[11px] opacity-80 mt-0.5 tabular-nums">
                        of {formatCurrency(daily.netReceipts ?? 0)} net receipts
                      </div>
                    </div>
                  </div>
                </div>
              </M3Card>
            </div>
          ) : (
            <M3Card variant="outlined" className="p-8 text-center text-sm text-on-surface-variant">
              No activity recorded for the selected date range.
            </M3Card>
          )}
        </div>
      )}

      {/* ENROLLMENT LEDGER LOOKUP TAB */}
      {activeTab === 'ledger' && (
        <div className="space-y-4">
          <M3Card variant="elevated" className="p-5 space-y-3">
            <h3 className="text-sm font-bold text-on-surface">Lookup Enrollment Ledger</h3>
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Search by student name or admission ID..."
                className="w-full h-10 pl-10 pr-9 rounded-full bg-surface-container border border-outline-variant/60 text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
              />
              {ledgerSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setLedgerSearch('');
                    setLookupId('');
                  }}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-on-surface-variant hover:bg-surface-container-high cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {dLedgerSearch.length >= 2 && (
                <div className="absolute left-0 right-0 top-full mt-2 z-20 rounded-2xl bg-surface-container-lowest border border-outline-variant shadow-lg overflow-hidden divide-y divide-outline-variant/50">
                  {ledgerSearching ? (
                    <div className="p-3 text-center text-xs text-on-surface-variant">Searching...</div>
                  ) : ledgerStudents.length === 0 ? (
                    <div className="p-3 text-center text-xs text-on-surface-variant">No students found</div>
                  ) : (
                    ledgerStudents.map((s) => (
                      <button
                        key={s._id}
                        type="button"
                        onClick={() => {
                          enrollmentService.getByStudentId(s._id).then((res) => {
                            const enrs = res.data?.data ?? [];
                            if (enrs.length > 0) {
                              const activeEnr = enrs.find((e) => e.status === 'ONGOING') ?? enrs[0];
                              setLookupId(activeEnr._id);
                              setLedgerSearch(`${s.firstName} ${s.lastName} · ${activeEnr.academicYear}`);
                            } else {
                              toast.error('No enrollments found for this student');
                            }
                          });
                        }}
                        className="w-full px-4 py-3 text-left hover:bg-surface-container transition-colors cursor-pointer"
                      >
                        <div className="text-sm font-semibold text-on-surface">
                          {s.firstName} {s.lastName}
                        </div>
                        <div className="text-xs font-mono text-on-surface-variant">
                          {s.admissionNumber} · {s.phone}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </M3Card>

          {lLoading ? (
            <div className="h-40 rounded-2xl bg-surface-container animate-pulse" />
          ) : ledgerData ? (
            <div className="space-y-4">
              <div className="max-w-xs">
                <M3MetricCard
                  label="Outstanding Balance"
                  value={formatCurrency(ledgerData.outstandingBalance ?? 0)}
                  caption="Remaining enrollment dues"
                  icon={AlertCircle}
                  tone={(ledgerData.outstandingBalance ?? 0) > 0 ? 'danger' : 'primary'}
                />
              </div>

              <M3Card variant="elevated" className="overflow-hidden">
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-outline-variant/60 bg-surface-container-low/80 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                        <th className="py-3 px-4">Date</th>
                        <th className="py-3 px-3">Type</th>
                        <th className="py-3 px-3">Reference</th>
                        <th className="py-3 px-3">Description</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/45 text-xs">
                      {ledgerData.ledger.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-10 text-center text-on-surface-variant">
                            No ledger entries found.
                          </td>
                        </tr>
                      ) : (
                        ledgerData.ledger.map((entry) => {
                          const isCredit = entry.type === 'CREDIT';
                          return (
                            <tr key={entry._id} className="hover:bg-surface-container-low/70">
                              <td className="py-3 px-4 text-on-surface-variant whitespace-nowrap">
                                {format(new Date(entry.createdAt), 'dd MMM yyyy hh:mm a')}
                              </td>
                              <td className="py-3 px-3">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    isCredit
                                      ? 'bg-tertiary-container text-on-tertiary-container'
                                      : 'bg-error-container text-on-error-container'
                                  }`}
                                >
                                  {entry.type}
                                </span>
                              </td>
                              <td className="py-3 px-3 font-semibold text-on-surface">
                                {entry.referenceType}
                              </td>
                              <td className="py-3 px-3 text-on-surface-variant">
                                <TruncatedText
                                  text={entry.description}
                                  maxWidth="200px"
                                  modalTitle="Transaction Description"
                                />
                              </td>
                              <td
                                className={`py-3 px-4 text-right font-bold tabular-nums whitespace-nowrap ${
                                  isCredit ? 'text-tertiary' : 'text-error'
                                }`}
                              >
                                {isCredit ? '+' : '-'}
                                {formatCurrency(entry.amount)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-outline-variant/50">
                  {ledgerData.ledger.length === 0 ? (
                    <div className="p-8 text-center text-xs text-on-surface-variant">
                      No ledger entries found.
                    </div>
                  ) : (
                    ledgerData.ledger.map((entry) => {
                      const isCredit = entry.type === 'CREDIT';
                      return (
                        <div key={entry._id} className="p-4 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  isCredit
                                    ? 'bg-tertiary-container text-on-tertiary-container'
                                    : 'bg-error-container text-on-error-container'
                                }`}
                              >
                                {entry.referenceType}
                              </span>
                              <div className="text-[11px] text-on-surface-variant mt-1">
                                {format(new Date(entry.createdAt), 'dd MMM yyyy · hh:mm a')}
                              </div>
                            </div>
                            <div
                              className={`text-sm font-bold tabular-nums ${
                                isCredit ? 'text-tertiary' : 'text-error'
                              }`}
                            >
                              {isCredit ? '+' : '-'}
                              {formatCurrency(entry.amount)}
                            </div>
                          </div>
                          <p className="text-xs text-on-surface-variant break-words">
                            {entry.description || '—'}
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>
              </M3Card>
            </div>
          ) : lookupId ? (
            <M3Card variant="outlined" className="p-8 text-center text-sm text-on-surface-variant">
              No ledger found for the selected enrollment.
            </M3Card>
          ) : null}
        </div>
      )}
    </div>
  );
}
