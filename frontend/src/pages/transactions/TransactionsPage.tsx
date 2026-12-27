import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  Receipt,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Tag,
  X,
} from 'lucide-react';
import { M3Button, M3Card, M3Chip, M3MetricCard } from '../../components/m3/M3Components';
import { useTopBarStore } from '../../store/topBarStore';
import { useDebounce } from '../../hooks/useDebounce';
import { classesService } from '../../api/services/classes.service';
import apiClient from '../../api/client';
import { formatCurrency } from '../../utils/currency';
import type { ApiResponse } from '../../types';

interface ExtendedTransaction {
  _id: string;
  enrollmentId: string;
  studentId: string;
  studentName: string;
  studentAdmissionNumber: string;
  studentPhone: string;
  className: string;
  academicYear: string;
  type: 'CREDIT' | 'DEBIT';
  amount: number;
  referenceType: 'PAYMENT' | 'CONCESSION' | 'ADJUSTMENT' | 'CANCELLATION';
  referenceId: string;
  paymentMode: 'CASH' | 'UPI' | 'CARD' | 'CHEQUE' | 'BANK_TRANSFER' | 'N/A';
  description: string;
  createdAt: string;
  createdBy: {
    _id: string;
    name: string;
    email: string;
  };
}

interface TransactionStats {
  totalCredits: number;
  totalDebits: number;
  totalConcessions: number;
  totalCount: number;
}

interface TransactionsPayload {
  transactions: ExtendedTransaction[];
  total: number;
  stats: TransactionStats;
}

interface UserOption {
  id?: string;
  _id?: string;
  name: string;
}

type TransactionQueryParams = {
  limit: number;
  skip: number;
  search?: string;
  type?: string;
  referenceType?: string;
  academicYear?: string;
  createdBy?: string;
  paymentMode?: string;
  startDate?: string;
  endDate?: string;
};

const REFERENCE_BADGE: Record<ExtendedTransaction['referenceType'], string> = {
  PAYMENT: 'bg-tertiary-container text-on-tertiary-container',
  CONCESSION: 'bg-secondary-container text-on-secondary-container',
  CANCELLATION: 'bg-error-container text-on-error-container',
  ADJUSTMENT: 'bg-surface-container-high text-on-surface-variant',
};

const MODE_LABELS: Record<ExtendedTransaction['paymentMode'], string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  CHEQUE: 'Cheque',
  BANK_TRANSFER: 'Bank Transfer',
  'N/A': '—',
};

const DEFAULT_YEARS = ['2026-27', '2025-26', '2024-25'];
const PAGE_LIMIT = 50;

export function TransactionsPage() {
  const navigate = useNavigate();
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const [search, setSearch] = useState('');
  const dSearch = useDebounce(search, 300);
  const [type, setType] = useState('');
  const [refType, setRefType] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [receiver, setReceiver] = useState('');
  const [paymentMode, setPaymentMode] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [activeQuickDate, setActiveQuickDate] = useState<'today' | 'yesterday' | 'week' | 'month' | ''>('');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [page, setPage] = useState(1);
  const [isExporting, setIsExporting] = useState(false);

  const { data: usersRes } = useQuery({
    queryKey: ['rbac-users'],
    queryFn: () => apiClient.get<ApiResponse<UserOption[]>>('/rbac/users'),
  });
  const usersList = usersRes?.data?.data ?? [];

  const { data: sessionsRes } = useQuery({
    queryKey: ['class-sessions'],
    queryFn: () => classesService.listSessions(),
  });
  const sessionOptions = useMemo(() => {
    const remote = sessionsRes?.data?.data ?? [];
    return Array.from(new Set([...DEFAULT_YEARS, ...remote])).sort((a, b) => b.localeCompare(a));
  }, [sessionsRes?.data?.data]);

  const queryParams = useMemo<TransactionQueryParams>(() => {
    const params: TransactionQueryParams = {
      limit: PAGE_LIMIT,
      skip: (page - 1) * PAGE_LIMIT,
    };
    if (dSearch) params.search = dSearch;
    if (type) params.type = type;
    if (refType) params.referenceType = refType;
    if (academicYear) params.academicYear = academicYear;
    if (receiver) params.createdBy = receiver;
    if (paymentMode) params.paymentMode = paymentMode;
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    return params;
  }, [page, dSearch, type, refType, academicYear, receiver, paymentMode, startDate, endDate]);

  const { data: txRes, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['reports-transactions', queryParams],
    queryFn: () => apiClient.get<ApiResponse<TransactionsPayload>>('/reports/transactions', { params: queryParams }),
  });

  const payload = txRes?.data?.data;
  const paginatedTransactions = payload?.transactions ?? [];
  const totalCount = payload?.total ?? 0;
  const stats: TransactionStats = payload?.stats ?? {
    totalCredits: 0,
    totalDebits: 0,
    totalConcessions: 0,
    totalCount: 0,
  };

  const totalPages = Math.ceil(totalCount / PAGE_LIMIT) || 1;
  const startIndex = (page - 1) * PAGE_LIMIT;

  const activeFilterCount = [type, refType, academicYear, receiver, paymentMode, startDate, endDate].filter(Boolean).length;

  const handleQuickDate = (range: 'today' | 'yesterday' | 'week' | 'month' | 'reset') => {
    const today = new Date();
    setPage(1);
    if (range === 'today') {
      const dateStr = format(today, 'yyyy-MM-dd');
      setStartDate(dateStr);
      setEndDate(dateStr);
      setActiveQuickDate('today');
    } else if (range === 'yesterday') {
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      const dateStr = format(yesterday, 'yyyy-MM-dd');
      setStartDate(dateStr);
      setEndDate(dateStr);
      setActiveQuickDate('yesterday');
    } else if (range === 'week') {
      const lastWeek = new Date(today);
      lastWeek.setDate(today.getDate() - 7);
      setStartDate(format(lastWeek, 'yyyy-MM-dd'));
      setEndDate(format(today, 'yyyy-MM-dd'));
      setActiveQuickDate('week');
    } else if (range === 'month') {
      const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
      setStartDate(format(firstDay, 'yyyy-MM-dd'));
      setEndDate(format(today, 'yyyy-MM-dd'));
      setActiveQuickDate('month');
    } else {
      setStartDate('');
      setEndDate('');
      setActiveQuickDate('');
    }
  };

  const resetFilters = () => {
    setSearch('');
    setType('');
    setRefType('');
    setAcademicYear('');
    setReceiver('');
    setPaymentMode('');
    setStartDate('');
    setEndDate('');
    setActiveQuickDate('');
    setPage(1);
  };

  const handleExportExcel = useCallback(async () => {
    setIsExporting(true);
    try {
      const exportParams: TransactionQueryParams = {
        ...queryParams,
        limit: 100000,
        skip: 0,
      };
      const res = await apiClient.get<ApiResponse<TransactionsPayload>>('/reports/transactions', {
        params: exportParams,
      });
      const allTxs = res.data?.data?.transactions ?? [];
      if (allTxs.length === 0) {
        toast.error('No transaction records found to export.');
        return;
      }

      const headers = [
        'Transaction ID',
        'Date & Time',
        'Student Name',
        'Admission ID',
        'Class & Section',
        'Academic Year',
        'Transaction Type',
        'Category',
        'Payment Mode',
        'Amount (INR)',
        'Authorized Receiver',
        'Description',
      ];

      const rows = allTxs.map((t) => [
        t._id,
        format(new Date(t.createdAt), 'yyyy-MM-dd HH:mm:ss'),
        `"${t.studentName.replace(/"/g, '""')}"`,
        t.studentAdmissionNumber,
        `"${t.className.replace(/"/g, '""')}"`,
        t.academicYear,
        t.type,
        t.referenceType,
        t.paymentMode,
        t.amount,
        `"${(t.createdBy?.name || 'System').replace(/"/g, '""')}"`,
        `"${(t.description || '').replace(/"/g, '""')}"`,
      ]);

      const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Transactions_Register_${format(new Date(), 'yyyy-MM-dd')}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Failed to export transaction register.');
    } finally {
      setIsExporting(false);
    }
  }, [queryParams]);

  useEffect(() => {
    setTopBar({
      title: 'Transactions',
      subtitle: 'Audit-grade financial ledger across collections, concessions, and reversals',
      actions: (
        <div className="flex items-center gap-2">
          <M3Button
            variant="outlined"
            size="sm"
            onClick={() => refetch()}
            disabled={isLoading || isFetching}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </M3Button>
          <M3Button
            variant="tonal"
            size="sm"
            onClick={handleExportExcel}
            disabled={totalCount === 0 || isExporting}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isExporting ? 'Exporting...' : 'Export CSV'}</span>
          </M3Button>
        </div>
      ),
    });
  }, [setTopBar, refetch, isLoading, isFetching, handleExportExcel, totalCount, isExporting]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  const pageNumbers = useMemo(() => {
    const maxVisible = 5;
    let start = Math.max(1, page - Math.floor(maxVisible / 2));
    const end = Math.min(totalPages, start + maxVisible - 1);
    if (end - start + 1 < maxVisible) {
      start = Math.max(1, end - maxVisible + 1);
    }
    const nums: number[] = [];
    for (let i = start; i <= end; i++) nums.push(i);
    return nums;
  }, [page, totalPages]);

  return (
    <div className="space-y-4">
      {/* Restricted Financial Metrics (Permitted in Transactions tab) */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <M3MetricCard
          label="Total Collected"
          value={formatCurrency(stats.totalCredits)}
          caption="Matching credits"
          icon={ArrowDownLeft}
          tone="primary"
        />
        <M3MetricCard
          label="Total Reversed"
          value={formatCurrency(stats.totalDebits)}
          caption="Cancellations & debits"
          icon={ArrowUpRight}
          tone="danger"
        />
        <M3MetricCard
          label="Concessions"
          value={formatCurrency(stats.totalConcessions)}
          caption="Fee waivers applied"
          icon={Tag}
          tone="neutral"
        />
        <M3MetricCard
          label="Filtered Entries"
          value={stats.totalCount.toLocaleString('en-IN')}
          caption="Matching active filters"
          icon={Receipt}
          tone="neutral"
        />
      </div>

      {/* Filter & Search Toolbar */}
      <M3Card variant="outlined" className="p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          {/* Student Search Input */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search student name or admission number..."
              className="w-full h-10 pl-10 pr-9 rounded-full bg-surface-container border border-outline-variant/60 text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setPage(1);
                }}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-on-surface-variant hover:bg-surface-container-high cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick Date Chips + Mobile Filters Toggle */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'yesterday', label: 'Yesterday' },
                { id: 'week', label: '7 Days' },
                { id: 'month', label: 'This Month' },
              ] as const
            ).map((item) => (
              <M3Chip
                key={item.id}
                selected={activeQuickDate === item.id}
                onClick={() =>
                  handleQuickDate(activeQuickDate === item.id ? 'reset' : item.id)
                }
              >
                {item.label}
              </M3Chip>
            ))}

            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              className={`sm:hidden inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                mobileFiltersOpen || activeFilterCount > 0
                  ? 'bg-secondary-container text-on-secondary-container border-transparent'
                  : 'bg-surface border-outline-variant text-on-surface-variant'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>

            {(activeFilterCount > 0 || search) && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 min-h-[36px] px-2.5 text-xs font-semibold text-primary hover:underline cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {/* Multi-facet Filters Grid (always visible on sm+, collapsible on mobile) */}
        <div
          className={`${
            mobileFiltersOpen ? 'grid' : 'hidden sm:grid'
          } grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-3 border-t border-outline-variant/45`}
        >
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
              Type
            </label>
            <select
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 px-2.5 rounded-xl bg-surface-container border border-outline-variant/70 text-xs font-medium text-on-surface focus:outline-none focus:border-primary"
            >
              <option value="">All Types</option>
              <option value="CREDIT">Credit (Collections)</option>
              <option value="DEBIT">Debit (Reversals)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
              Category
            </label>
            <select
              value={refType}
              onChange={(e) => {
                setRefType(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 px-2.5 rounded-xl bg-surface-container border border-outline-variant/70 text-xs font-medium text-on-surface focus:outline-none focus:border-primary"
            >
              <option value="">All Categories</option>
              <option value="PAYMENT">Payment</option>
              <option value="CONCESSION">Concession</option>
              <option value="CANCELLATION">Cancellation</option>
              <option value="ADJUSTMENT">Adjustment</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
              Mode
            </label>
            <select
              value={paymentMode}
              onChange={(e) => {
                setPaymentMode(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 px-2.5 rounded-xl bg-surface-container border border-outline-variant/70 text-xs font-medium text-on-surface focus:outline-none focus:border-primary"
            >
              <option value="">All Modes</option>
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="CARD">Card</option>
              <option value="CHEQUE">Cheque</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
              Receiver
            </label>
            <select
              value={receiver}
              onChange={(e) => {
                setReceiver(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 px-2.5 rounded-xl bg-surface-container border border-outline-variant/70 text-xs font-medium text-on-surface focus:outline-none focus:border-primary"
            >
              <option value="">All Receivers</option>
              {usersList.map((u) => {
                const uid = u.id || u._id || '';
                return (
                  <option key={uid} value={uid}>
                    {u.name}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
              Academic Year
            </label>
            <select
              value={academicYear}
              onChange={(e) => {
                setAcademicYear(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 px-2.5 rounded-xl bg-surface-container border border-outline-variant/70 text-xs font-medium text-on-surface focus:outline-none focus:border-primary"
            >
              <option value="">All Years</option>
              {sessionOptions.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="col-span-2 sm:col-span-3 lg:col-span-1">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant mb-1">
              Date Range
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={startDate}
                aria-label="Start date"
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setActiveQuickDate('');
                  setPage(1);
                }}
                className="w-full h-9 px-2 rounded-xl bg-surface-container border border-outline-variant/70 text-[11px] text-on-surface focus:outline-none focus:border-primary"
              />
              <span className="text-[11px] text-on-surface-variant shrink-0">–</span>
              <input
                type="date"
                value={endDate}
                aria-label="End date"
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setActiveQuickDate('');
                  setPage(1);
                }}
                className="w-full h-9 px-2 rounded-xl bg-surface-container border border-outline-variant/70 text-[11px] text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
          </div>
        </div>
      </M3Card>

      {/* Register Table & Mobile Cards */}
      <M3Card variant="elevated" className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-outline-variant/50 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-bold text-on-surface">Transaction Register</h3>
          </div>
          <span className="text-xs text-on-surface-variant tabular-nums">
            {totalCount > 0
              ? `Showing ${startIndex + 1}–${Math.min(startIndex + PAGE_LIMIT, totalCount)} of ${totalCount}`
              : '0 entries'}
          </span>
        </div>

        {isLoading ? (
          <div className="p-4 space-y-2.5">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-14 rounded-xl bg-surface-container animate-pulse" />
            ))}
          </div>
        ) : paginatedTransactions.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Receipt className="w-10 h-10 text-on-surface-variant/40 mx-auto" />
            <h4 className="text-sm font-bold text-on-surface">No transactions found</h4>
            <p className="text-xs text-on-surface-variant">
              Try adjusting your search query or clearing active filters.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-outline-variant/60 bg-surface-container-low/80 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-3">Student</th>
                    <th className="py-3 px-3">Class &amp; Year</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Mode</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-3">Receiver</th>
                    <th className="py-3 px-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/45 text-xs">
                  {paginatedTransactions.map((tx) => {
                    const isCredit = tx.type === 'CREDIT';
                    return (
                      <tr
                        key={tx._id}
                        className="hover:bg-surface-container-low/70 transition-colors"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-semibold text-on-surface">
                            {format(new Date(tx.createdAt), 'dd MMM yyyy')}
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            {format(new Date(tx.createdAt), 'hh:mm a')}
                          </div>
                        </td>

                        <td className="py-3 px-3 max-w-[200px]">
                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/ledger?studentId=${tx.studentId}&enrollmentId=${tx.enrollmentId}`)
                            }
                            title="Open student fee ledger"
                            className="text-left group cursor-pointer"
                          >
                            <div className="font-semibold text-primary group-hover:underline truncate">
                              {tx.studentName}
                            </div>
                            <div className="text-[11px] font-mono text-on-surface-variant">
                              {tx.studentAdmissionNumber}
                            </div>
                          </button>
                        </td>

                        <td className="py-3 px-3 max-w-[190px]">
                          <div className="font-semibold text-on-surface truncate">
                            {tx.className}
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            {tx.academicYear}
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              REFERENCE_BADGE[tx.referenceType]
                            }`}
                          >
                            {tx.referenceType}
                          </span>
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-surface-container border border-outline-variant/60 text-[11px] font-medium text-on-surface-variant">
                            {MODE_LABELS[tx.paymentMode] ?? tx.paymentMode}
                          </span>
                        </td>

                        <td
                          className={`py-3 px-3 text-right font-bold text-sm tabular-nums whitespace-nowrap ${
                            isCredit ? 'text-tertiary' : 'text-error'
                          }`}
                        >
                          {isCredit ? '+' : '-'}
                          {formatCurrency(tx.amount)}
                        </td>

                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded-full bg-primary-container text-on-primary-container inline-flex items-center justify-center text-[10px] font-bold shrink-0">
                              {(tx.createdBy?.name || 'S').charAt(0).toUpperCase()}
                            </span>
                            <span className="font-medium text-on-surface truncate max-w-[110px]">
                              {tx.createdBy?.name || 'System'}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-4 max-w-[220px] text-on-surface-variant truncate">
                          {tx.description || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Cards */}
            <div className="lg:hidden divide-y divide-outline-variant/50">
              {paginatedTransactions.map((tx) => {
                const isCredit = tx.type === 'CREDIT';
                return (
                  <div key={tx._id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/ledger?studentId=${tx.studentId}&enrollmentId=${tx.enrollmentId}`)
                        }
                        className="text-left min-w-0 cursor-pointer"
                      >
                        <div className="text-sm font-bold text-primary truncate">
                          {tx.studentName}
                        </div>
                        <div className="text-[11px] text-on-surface-variant truncate mt-0.5">
                          <span className="font-mono">{tx.studentAdmissionNumber}</span> · {tx.className} (
                          {tx.academicYear})
                        </div>
                      </button>

                      <div
                        className={`text-sm font-bold tabular-nums shrink-0 ${
                          isCredit ? 'text-tertiary' : 'text-error'
                        }`}
                      >
                        {isCredit ? '+' : '-'}
                        {formatCurrency(tx.amount)}
                      </div>
                    </div>

                    <div className="flex items-center flex-wrap gap-1.5">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          REFERENCE_BADGE[tx.referenceType]
                        }`}
                      >
                        {tx.referenceType}
                      </span>
                      {tx.paymentMode !== 'N/A' && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-surface-container border border-outline-variant/60 text-[10px] font-medium text-on-surface-variant">
                          {MODE_LABELS[tx.paymentMode] ?? tx.paymentMode}
                        </span>
                      )}
                      <span className="text-[11px] text-on-surface-variant ml-auto">
                        {format(new Date(tx.createdAt), 'dd MMM · hh:mm a')}
                      </span>
                    </div>

                    {(tx.description || tx.createdBy?.name) && (
                      <div className="text-xs text-on-surface-variant flex items-center justify-between gap-2 pt-1 border-t border-outline-variant/40">
                        <span className="truncate">{tx.description || '—'}</span>
                        <span className="shrink-0 font-medium text-on-surface">
                          {tx.createdBy?.name || 'System'}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* M3 Pagination Footer */}
        {totalCount > 0 && (
          <div className="px-4 py-3 border-t border-outline-variant/50 bg-surface-container-low/50 flex flex-col sm:flex-row items-center justify-between gap-3">
            <span className="text-xs text-on-surface-variant tabular-nums">
              Page <strong className="text-on-surface">{page}</strong> of{' '}
              <strong className="text-on-surface">{totalPages}</strong> · {totalCount} records
            </span>

            <div className="flex items-center gap-1.5">
              <M3Button
                variant="outlined"
                size="sm"
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Prev</span>
              </M3Button>

              <div className="hidden sm:flex items-center gap-1">
                {pageNumbers.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setPage(num)}
                    className={`w-8 h-8 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                      page === num
                        ? 'bg-primary text-on-primary shadow-2xs'
                        : 'text-on-surface-variant hover:bg-surface-container-high'
                    }`}
                  >
                    {num}
                  </button>
                ))}
              </div>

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
          </div>
        )}
      </M3Card>
    </div>
  );
}
