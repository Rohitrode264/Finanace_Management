import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Calendar, IndianRupee, Search, UserPlus, Users, X } from 'lucide-react';
import { M3Button, M3Card, M3MetricCard } from '../../components/m3/M3Components';
import { EmptyState } from '../../components/ui/EmptyState';
import { useTopBarStore } from '../../store/topBarStore';
import { usePermission } from '../../hooks/usePermission';
import apiClient from '../../api/client';
import { formatCurrency } from '../../utils/currency';

interface AdmissionStudent {
  name: string;
  admissionNumber: string;
  enrollmentClass: string;
  deposited: number;
  totalPaid: number;
  left: number;
  collectedBy: string;
}

export function AdmissionsPage() {
  const navigate = useNavigate();
  const canCreateStudent = usePermission('CREATE_STUDENT');
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [searchQuery, setSearchQuery] = useState('');

  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const { data: reportRes, isLoading } = useQuery({
    queryKey: ['admissions-daily', selectedDate],
    queryFn: () => apiClient.get(`/reports/daily-admissions?date=${selectedDate}`),
  });

  const dailyAdmissions = reportRes?.data?.data;
  const admissionCount: number = dailyAdmissions?.total ?? 0;
  const admissionStudents: AdmissionStudent[] = useMemo(
    () => dailyAdmissions?.students ?? [],
    [dailyAdmissions]
  );

  const isToday = selectedDate === todayStr;
  const formattedDate = format(new Date(`${selectedDate}T00:00:00`), 'dd MMM yyyy');

  useEffect(() => {
    setTopBar({
      title: 'Daily Admissions',
      subtitle: isToday
        ? `New student admissions for today (${formattedDate})`
        : `Admissions recorded on ${formattedDate}`,
      actions: (
        <div className="flex items-center gap-2">
          {!isToday && (
            <M3Button
              variant="tonal"
              size="sm"
              onClick={() => setSelectedDate(todayStr)}
            >
              Today
            </M3Button>
          )}
          <label className="inline-flex items-center gap-2 h-9 px-3.5 rounded-full border border-outline-variant bg-surface-container-lowest text-xs font-medium text-on-surface cursor-pointer hover:bg-surface-container transition-colors">
            <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
            <input
              type="date"
              value={selectedDate}
              max={todayStr}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="bg-transparent text-xs font-semibold text-on-surface focus:outline-none cursor-pointer"
            />
          </label>
          {canCreateStudent && (
            <M3Button variant="filled" size="sm" onClick={() => navigate('/students/new')}>
              <UserPlus className="w-4 h-4" />
              <span>New Admission</span>
            </M3Button>
          )}
        </div>
      ),
    });
  }, [setTopBar, selectedDate, todayStr, isToday, formattedDate, canCreateStudent, navigate]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return admissionStudents;
    return admissionStudents.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.admissionNumber.toLowerCase().includes(q) ||
        (s.enrollmentClass || '').toLowerCase().includes(q) ||
        (s.collectedBy || '').toLowerCase().includes(q)
    );
  }, [admissionStudents, searchQuery]);

  const totalDeposited = useMemo(
    () => admissionStudents.reduce((sum, s) => sum + (s.deposited || 0), 0),
    [admissionStudents]
  );
  const totalPaidSum = useMemo(
    () => admissionStudents.reduce((sum, s) => sum + (s.totalPaid || 0), 0),
    [admissionStudents]
  );
  const totalOutstanding = useMemo(
    () => admissionStudents.reduce((sum, s) => sum + (s.left || 0), 0),
    [admissionStudents]
  );

  return (
    <div className="max-w-[1600px] mx-auto space-y-4">
      {/* ── M3 3-Column Summary Strip ── */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-[92px] rounded-2xl bg-surface-container animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <M3MetricCard
            label={isToday ? "Today's Admissions" : 'Admissions on Date'}
            value={admissionCount}
            caption={admissionCount === 1 ? 'New student enrolled' : 'New students enrolled'}
            icon={UserPlus}
            tone="primary"
            badge={isToday ? 'Today' : formattedDate}
          />

          <M3MetricCard
            label="Initial Deposited"
            value={formatCurrency(totalDeposited)}
            caption={`Collected across ${admissionCount} ${admissionCount === 1 ? 'admission' : 'admissions'}`}
            icon={IndianRupee}
          />

          <M3MetricCard
            label="Balance Due (Admissions)"
            value={formatCurrency(totalOutstanding)}
            caption="Remaining fee for listed students"
            icon={Users}
            tone={totalOutstanding > 0 ? 'danger' : 'neutral'}
          />
        </div>
      )}

      {/* ── Admissions List / Empty / Loading ── */}
      {isLoading ? (
        <div className="h-72 rounded-3xl bg-surface-container animate-pulse" />
      ) : admissionCount === 0 ? (
        <M3Card variant="elevated" className="p-6 sm:p-10">
          <EmptyState
            type="students"
            title={isToday ? 'No New Admissions Today' : `No Admissions on ${formattedDate}`}
            description={
              isToday
                ? 'New student registrations will appear here automatically as they are enrolled.'
                : 'No new students were enrolled on this date. Select another date above.'
            }
          />
          {!isToday && (
            <div className="mt-4 flex justify-center">
              <M3Button variant="tonal" size="sm" onClick={() => setSelectedDate(todayStr)}>
                View Today&apos;s Admissions
              </M3Button>
            </div>
          )}
        </M3Card>
      ) : (
        <M3Card variant="elevated" className="overflow-hidden">
          {/* Search & Count Header */}
          <div className="p-4 sm:px-5 border-b border-outline-variant/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm sm:text-base font-semibold text-on-surface">
                Enrolled Students
              </h2>
              <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant tabular-nums">
                {filteredStudents.length}
                {searchQuery.trim() ? ` / ${admissionCount}` : ''}
              </span>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student, class, collector..."
                className="w-full h-9 pl-9 pr-8 rounded-full bg-surface-container-low border border-outline-variant/70 text-xs text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <div className="p-10 text-center text-sm text-on-surface-variant">
              No admissions matched &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-outline-variant/60 bg-surface-container-low/70 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                      <th className="py-3 pl-5 pr-2 w-10">#</th>
                      <th className="py-3 px-3">Student</th>
                      <th className="py-3 px-3">Adm. No.</th>
                      <th className="py-3 px-3">Program</th>
                      <th className="py-3 px-3 text-right">Deposited</th>
                      <th className="py-3 px-3 text-right">Total Paid</th>
                      <th className="py-3 px-3 text-right">Balance</th>
                      <th className="py-3 pl-3 pr-5">Collected By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/50 text-sm">
                    {filteredStudents.map((s, idx) => (
                      <tr
                        key={`${s.admissionNumber}-${idx}`}
                        className="hover:bg-surface-container-low/60 transition-colors"
                      >
                        <td className="py-3.5 pl-5 pr-2 text-xs font-medium text-on-surface-variant tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center text-xs font-bold shrink-0">
                              {s.name.charAt(0).toUpperCase()}
                            </div>
                            <span className="font-semibold text-on-surface truncate">
                              {s.name}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 font-mono text-xs text-on-surface-variant whitespace-nowrap">
                          {s.admissionNumber}
                        </td>
                        <td className="py-3.5 px-3 text-xs font-medium text-on-surface">
                          <span className="inline-flex px-2.5 py-1 rounded-lg bg-surface-container text-on-surface-variant">
                            {s.enrollmentClass || 'N/A'}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-right font-semibold text-on-surface tabular-nums whitespace-nowrap">
                          {formatCurrency(s.deposited)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-medium text-on-surface-variant tabular-nums whitespace-nowrap">
                          {formatCurrency(s.totalPaid)}
                        </td>
                        <td
                          className={`py-3.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                            s.left > 0 ? 'text-error' : 'text-on-surface-variant'
                          }`}
                        >
                          {formatCurrency(s.left)}
                        </td>
                        <td className="py-3.5 pl-3 pr-5 text-xs font-medium text-on-surface-variant whitespace-nowrap">
                          {s.collectedBy}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-outline-variant bg-surface-container-low/80 text-sm font-semibold text-on-surface">
                      <td colSpan={4} className="py-3.5 pl-5 pr-3">
                        Total ({admissionCount} {admissionCount === 1 ? 'student' : 'students'})
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums whitespace-nowrap">
                        {formatCurrency(totalDeposited)}
                      </td>
                      <td className="py-3.5 px-3 text-right tabular-nums whitespace-nowrap text-on-surface-variant">
                        {formatCurrency(totalPaidSum)}
                      </td>
                      <td
                        className={`py-3.5 px-3 text-right tabular-nums whitespace-nowrap ${
                          totalOutstanding > 0 ? 'text-error' : 'text-on-surface'
                        }`}
                      >
                        {formatCurrency(totalOutstanding)}
                      </td>
                      <td className="py-3.5 pl-3 pr-5" />
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-outline-variant/60">
                {filteredStudents.map((s, idx) => (
                  <div key={`${s.admissionNumber}-${idx}`} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center text-xs font-bold shrink-0">
                          {s.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-on-surface truncate">
                            {s.name}
                          </div>
                          <div className="text-xs font-mono text-on-surface-variant">
                            {s.admissionNumber}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-surface-container text-on-surface-variant shrink-0">
                        {s.enrollmentClass || 'N/A'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                      <div className="p-2 rounded-xl bg-surface-container-low">
                        <div className="text-[10.5px] text-on-surface-variant">Deposited</div>
                        <div className="font-semibold text-on-surface tabular-nums mt-0.5">
                          {formatCurrency(s.deposited)}
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-surface-container-low">
                        <div className="text-[10.5px] text-on-surface-variant">Total Paid</div>
                        <div className="font-semibold text-on-surface tabular-nums mt-0.5">
                          {formatCurrency(s.totalPaid)}
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-surface-container-low">
                        <div className="text-[10.5px] text-on-surface-variant">Balance</div>
                        <div
                          className={`font-semibold tabular-nums mt-0.5 ${
                            s.left > 0 ? 'text-error' : 'text-on-surface'
                          }`}
                        >
                          {formatCurrency(s.left)}
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-on-surface-variant">
                      Collected by <strong className="text-on-surface">{s.collectedBy}</strong>
                    </div>
                  </div>
                ))}

                {/* Mobile Total Summary Row */}
                <div className="p-4 bg-surface-container-low/80 space-y-1.5 text-xs">
                  <div className="font-semibold text-on-surface-variant uppercase tracking-wider text-[10.5px]">
                    Summary · {admissionCount} {admissionCount === 1 ? 'student' : 'students'}
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Total Deposited</span>
                    <strong className="text-on-surface tabular-nums">{formatCurrency(totalDeposited)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Balance Due</span>
                    <strong className={`tabular-nums ${totalOutstanding > 0 ? 'text-error' : 'text-on-surface'}`}>
                      {formatCurrency(totalOutstanding)}
                    </strong>
                  </div>
                </div>
              </div>
            </>
          )}
        </M3Card>
      )}
    </div>
  );
}
