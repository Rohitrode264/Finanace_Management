import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  CreditCard,
  FileText,
  GraduationCap,
  IndianRupee,
  Layers,
  Plus,
  RefreshCw,
  UserPlus,
} from 'lucide-react';
import { M3Button, M3Card, M3MetricCard } from '../../components/m3/M3Components';
import { useTopBarStore } from '../../store/topBarStore';
import { usePermission } from '../../hooks/usePermission';
import { useAuthStore } from '../../store/authStore';
import apiClient from '../../api/client';
import { formatCurrency } from '../../utils/currency';

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function getDateString() {
  return new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

interface DailyStudentActivity {
  name: string;
  admissionNumber: string;
  enrollmentClass: string;
  deposited: number;
  paymentMode: string;
  tag?: string;
}

const REFETCH_INTERVAL = 30; // seconds

export function DashboardPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const canCreatePayment = usePermission('CREATE_PAYMENT');
  const canViewReport = usePermission('VIEW_REPORT');
  const canViewStudent = usePermission('VIEW_STUDENT');
  const canCreateStudent = usePermission('CREATE_STUDENT');

  const [countdown, setCountdown] = useState(REFETCH_INTERVAL);
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const {
    data: dashboardRes,
    dataUpdatedAt,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['dashboard', 'stats'],
    queryFn: () => apiClient.get('/reports/dashboard-stats'),
    refetchInterval: REFETCH_INTERVAL * 1000,
  });

  useEffect(() => {
    const firstName = user?.name?.split(' ')[0] || 'Admin';
    setTopBar({
      title: `${getGreeting()}, ${firstName}`,
      subtitle: getDateString(),
      actions: (
        <>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-full border border-outline-variant bg-surface-container-lowest text-xs font-medium text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
            title="Refresh dashboard stats now"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-primary ${isFetching ? 'animate-spin' : ''}`} />
            <span>
              Sync in <strong className="text-on-surface tabular-nums">{countdown}s</strong>
            </span>
          </button>

          {canCreatePayment && (
            <M3Button variant="filled" size="sm" onClick={() => navigate('/payments')}>
              <Plus className="w-4 h-4" />
              <span>Collect Payment</span>
            </M3Button>
          )}
        </>
      ),
    });
  }, [setTopBar, user?.name, isFetching, countdown, canCreatePayment, navigate, refetch]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  useEffect(() => {
    const updateCountdown = () => {
      if (!dataUpdatedAt) {
        setCountdown(REFETCH_INTERVAL);
        return;
      }
      const elapsedSec = Math.floor((Date.now() - dataUpdatedAt) / 1000);
      const remaining = REFETCH_INTERVAL - (elapsedSec % REFETCH_INTERVAL);
      setCountdown(remaining === 0 ? REFETCH_INTERVAL : remaining);
    };
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [dataUpdatedAt]);

  const stats = dashboardRes?.data?.data;
  const dailyReport = stats?.daily;
  const totalStudents = stats?.stats?.totalStudents ?? 0;
  const totalEnrollments = stats?.stats?.totalEnrollments ?? 0;
  const totalClasses = stats?.stats?.totalClasses ?? 0;
  const todayAdmissionCount = dailyReport?.newAdmissions?.total ?? 0;

  const recentActivity = useMemo<DailyStudentActivity[]>(() => {
    const newList = ((dailyReport?.newAdmissions?.students ?? []) as DailyStudentActivity[]).map((s) => ({
      ...s,
      tag: 'Admission',
    }));
    const existingList = ((dailyReport?.existingStudentsActivity ?? []) as DailyStudentActivity[]).map((s) => ({
      ...s,
      tag: 'Installment',
    }));
    return [...newList, ...existingList].slice(0, 5);
  }, [dailyReport]);

  const actionItems = [
    {
      label: 'Collect Fee Payment',
      description: 'Record fee installments & print official receipt',
      icon: CreditCard,
      path: '/payments',
      allowed: canCreatePayment,
    },
    {
      label: 'New Student Admission',
      description: 'Register a new student profile & enrollment',
      icon: Plus,
      path: '/students',
      allowed: canCreateStudent,
    },
    {
      label: 'Student Ledger',
      description: 'Search student balances & payment history',
      icon: Layers,
      path: '/ledger',
      allowed: canViewReport,
    },
    {
      label: 'Financial Reports',
      description: 'Daily collections, concessions & exports',
      icon: FileText,
      path: '/reports',
      allowed: canViewReport,
    },
  ].filter((a) => a.allowed);

  return (
    <div className="max-w-[1600px] mx-auto space-y-4">
      {isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-[92px] rounded-2xl bg-surface-container animate-pulse" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 h-72 rounded-2xl bg-surface-container animate-pulse" />
            <div className="lg:col-span-5 h-72 rounded-2xl bg-surface-container animate-pulse" />
          </div>
        </div>
      ) : (
        <>
          {/* ── 4-Column Disciplined M3 Metric Grid ── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {canViewReport && (
              <M3MetricCard
                label="Today's Collections"
                value={formatCurrency(dailyReport?.totalCollected ?? 0)}
                caption={`Net receipts: ${formatCurrency(dailyReport?.netReceipts ?? 0)}`}
                icon={IndianRupee}
                tone="primary"
                badge="Today"
              />
            )}

            <M3MetricCard
              label="Today's Admissions"
              value={todayAdmissionCount}
              caption={todayAdmissionCount === 1 ? 'New admission today' : 'New admissions today'}
              icon={UserPlus}
              onClick={() => navigate('/admissions')}
              trailing={<ArrowRight className="w-4 h-4 text-primary shrink-0 mb-0.5" />}
            />

            {canViewReport && (
              <M3MetricCard
                label="Active Enrollments"
                value={totalEnrollments.toLocaleString()}
                caption={`Across ${totalClasses} active classes`}
                icon={BookOpen}
              />
            )}

            {canViewStudent && (
              <M3MetricCard
                label="Registered Students"
                value={totalStudents.toLocaleString()}
                caption={`${dailyReport?.entryCount ?? 0} ledger entries today`}
                icon={GraduationCap}
              />
            )}
          </div>

          {/* ── Main M3 Workspace: Financial Breakdown + Quick Navigation ── */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left Column (7/12): Daily Ledger Summary */}
            {canViewReport && dailyReport && (
              <div className="lg:col-span-7 space-y-4">
                <M3Card variant="elevated" className="p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-3 mb-3.5">
                    <div>
                      <h2 className="text-sm sm:text-base font-semibold text-on-surface">
                        Daily Financial Summary
                      </h2>
                      <p className="text-xs text-on-surface-variant mt-0.5">
                        Ledger totals recorded today
                      </p>
                    </div>
                    <M3Button variant="text" size="sm" onClick={() => navigate('/reports')}>
                      <span>View Reports</span>
                      <ChevronRight className="w-4 h-4" />
                    </M3Button>
                  </div>

                  {/* Primary Net Metric Today */}
                  <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/50 mb-4 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-medium text-on-surface-variant">
                        Net Receipts Today
                      </span>
                      <div className="text-xl sm:text-2xl font-bold text-on-surface tabular-nums mt-0.5">
                        {formatCurrency(dailyReport.netReceipts ?? 0)}
                      </div>
                    </div>
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-primary-container text-on-primary-container">
                      {dailyReport.entryCount ?? 0} entries today
                    </span>
                  </div>

                  {/* M3 Hairline Divider List */}
                  <div className="divide-y divide-outline-variant/60">
                    <div className="flex items-center justify-between py-3 text-sm">
                      <span className="text-on-surface-variant">Gross Fee Collected</span>
                      <span className="font-semibold text-on-surface tabular-nums">
                        {formatCurrency(dailyReport.totalCollected ?? 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3 text-sm">
                      <span className="text-on-surface-variant">Concessions Applied</span>
                      <span className="font-semibold text-on-surface tabular-nums">
                        {formatCurrency(dailyReport.totalConcessions ?? 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-3 text-sm">
                      <span className="text-on-surface-variant">Cancellations / Reversals</span>
                      <span
                        className={`font-semibold tabular-nums ${
                          (dailyReport.totalCancellations ?? 0) > 0
                            ? 'text-error'
                            : 'text-on-surface'
                        }`}
                      >
                        {formatCurrency(dailyReport.totalCancellations ?? 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-3 text-sm">
                      <span className="text-on-surface-variant">Total Ledger Entries</span>
                      <span className="font-semibold text-on-surface tabular-nums">
                        {dailyReport.entryCount ?? 0}
                      </span>
                    </div>
                  </div>
                </M3Card>

                {/* Recent Payments Today (if any) */}
                {recentActivity.length > 0 && (
                  <M3Card variant="outlined" className="p-5 sm:p-6">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <h2 className="text-base font-semibold text-on-surface">
                        Today&apos;s Activity
                      </h2>
                      <button
                        type="button"
                        onClick={() => navigate('/admissions')}
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        View all
                      </button>
                    </div>
                    <div className="divide-y divide-outline-variant/60">
                      {recentActivity.map((item, idx) => (
                        <div
                          key={`${item.admissionNumber}-${idx}`}
                          className="flex items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-on-surface truncate">
                              {item.name}
                            </div>
                            <div className="text-xs text-on-surface-variant mt-0.5 truncate">
                              {item.enrollmentClass} · {item.tag} · {item.paymentMode}
                            </div>
                          </div>
                          <span className="text-sm font-semibold text-on-surface tabular-nums shrink-0">
                            {formatCurrency(item.deposited ?? 0)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </M3Card>
                )}
              </div>
            )}

            {/* Right Column (5/12): M3 Action List */}
            {actionItems.length > 0 && (
              <M3Card
                variant="elevated"
                className={`${canViewReport && dailyReport ? 'lg:col-span-5' : 'lg:col-span-12'} p-5 sm:p-6`}
              >
                <h2 className="text-base font-semibold text-on-surface mb-1">
                  Quick Navigation
                </h2>
                <p className="text-xs text-on-surface-variant mb-4">
                  Jump directly to core finance workflows
                </p>

                <div className="divide-y divide-outline-variant/60">
                  {actionItems.map((action) => (
                    <button
                      key={action.path}
                      type="button"
                      onClick={() => navigate(action.path)}
                      className="w-full flex items-center justify-between gap-3 py-3.5 text-left group hover:bg-surface-container-low/80 -mx-2 px-2 rounded-xl transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-on-surface-variant group-hover:bg-primary-container group-hover:text-on-primary-container transition-colors shrink-0">
                          <action.icon className="w-[18px] h-[18px]" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-on-surface">
                            {action.label}
                          </div>
                          <div className="text-xs text-on-surface-variant truncate mt-0.5">
                            {action.description}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-on-surface-variant group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0" />
                    </button>
                  ))}
                </div>
              </M3Card>
            )}
          </div>
        </>
      )}
    </div>
  );
}
