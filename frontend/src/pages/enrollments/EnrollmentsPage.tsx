import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Plus,
  Search,
  Tag,
  User,
  X,
} from 'lucide-react';
import { M3BottomSheet, M3Button, M3Card } from '../../components/m3/M3Components';
import { EmptyState } from '../../components/ui/EmptyState';
import { TruncatedText } from '../../components/ui/TruncatedText';
import { useTopBarStore } from '../../store/topBarStore';
import { usePermission } from '../../hooks/usePermission';
import { useDebounce } from '../../hooks/useDebounce';
import { enrollmentService } from '../../api/services/enrollment.service';
import { studentsService } from '../../api/services/students.service';
import { classesService } from '../../api/services/classes.service';
import { formatCurrency } from '../../utils/currency';
import type {
  AcademicClass,
  ClassTemplate,
  ConcessionType,
  Enrollment,
  EnrollmentStatus,
  Student,
} from '../../types';

const concessionSchema = z.object({
  concessionType: z.enum(['PERCENTAGE', 'FLAT'] as const),
  concessionValue: z.number().positive('Value must be positive'),
  reason: z.string().max(300).optional(),
});
type ConcessionForm = z.infer<typeof concessionSchema>;

type EnrollmentWithBalance = Enrollment & { outstandingBalance?: number };

const STATUS_BADGE: Record<EnrollmentStatus, { label: string; cls: string }> = {
  ONGOING: {
    label: 'Ongoing',
    cls: 'bg-tertiary-container text-on-tertiary-container',
  },
  COMPLETED: {
    label: 'Completed',
    cls: 'bg-primary-container text-on-primary-container',
  },
  CANCELLED: {
    label: 'Cancelled',
    cls: 'bg-error-container text-on-error-container',
  },
};

function safeFormatDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return '—';
  return format(parsed, 'dd MMM yyyy');
}

function resolveStudent(studentRef: Student | string | null | undefined): Student | null {
  if (!studentRef || typeof studentRef === 'string') return null;
  return studentRef;
}

function resolveClass(classRef: AcademicClass | string | null | undefined): AcademicClass | null {
  if (!classRef || typeof classRef === 'string') return null;
  return classRef;
}

function formatClassLabel(classRef: AcademicClass | string | null | undefined, fallbackId?: string): string {
  const cls = resolveClass(classRef);
  if (!cls) {
    return fallbackId ? `Enrollment #${fallbackId.slice(-6)}` : '—';
  }
  const tpl = typeof cls.templateId === 'object' ? (cls.templateId as ClassTemplate) : null;
  if (tpl) {
    return `Class ${tpl.grade}${tpl.stream ? ` · ${tpl.stream}` : ''}${tpl.board ? ` (${tpl.board})` : ''} — Sec ${cls.section}`;
  }
  return `Class ID: ${cls._id.slice(-6)} — Sec ${cls.section}`;
}

function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err) {
    const resp = (err as { response?: { data?: { error?: string; message?: string } } }).response;
    if (resp?.data?.error) return resp.data.error;
    if (resp?.data?.message) return resp.data.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

const DEFAULT_ACADEMIC_YEAR = `${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(-2)}`;
const LEDGER_LIMIT = 10;

export function EnrollmentsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const [currentEnrollment, setCurrentEnrollment] = useState<EnrollmentWithBalance | null>(null);
  const [ledgerSearch, setLedgerSearch] = useState('');
  const dLedgerSearch = useDebounce(ledgerSearch, 300);
  const [ledgerSkip, setLedgerSkip] = useState(0);

  // Modals
  const [showEnrollForm, setShowEnrollForm] = useState(false);
  const [showConcessionForm, setShowConcessionForm] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);

  // New enrollment state
  const [studentSearch, setStudentSearch] = useState('');
  const dStudentSearch = useDebounce(studentSearch, 300);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [enrollYear, setEnrollYear] = useState(DEFAULT_ACADEMIC_YEAR);
  const [selectedClass, setSelectedClass] = useState<AcademicClass | null>(null);

  // Transfer state
  const [transferTargetClassId, setTransferTargetClassId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [changeConcession, setChangeConcession] = useState(false);
  const [transferConcessionType, setTransferConcessionType] = useState<ConcessionType>('NONE');
  const [transferConcessionValue, setTransferConcessionValue] = useState('0');

  const canCreate = usePermission('CREATE_ENROLLMENT');
  const canConcession = usePermission('APPLY_CONCESSION');
  const canTransfer = usePermission('TRANSFER_ENROLLMENT');

  const { data: studentsRes, isFetching: sLoading } = useQuery({
    queryKey: ['enroll-student-search', dStudentSearch],
    queryFn: () => studentsService.list({ search: dStudentSearch, limit: 8 }),
    enabled: dStudentSearch.length >= 2 && showEnrollForm && !selectedStudent,
  });

  const { data: ledgerStudentsRes, isFetching: ledgerSearchLoading } = useQuery({
    queryKey: ['ledger-student-search', dLedgerSearch],
    queryFn: () => studentsService.list({ search: dLedgerSearch, limit: 5 }),
    enabled: dLedgerSearch.length >= 2 && !currentEnrollment,
  });

  const { data: classesRes } = useQuery({
    queryKey: ['academic-classes', enrollYear],
    queryFn: () => classesService.listClasses(enrollYear),
    enabled: showEnrollForm && Boolean(selectedStudent) && enrollYear.length >= 6,
  });

  const { data: allEnrollmentsRes, isLoading: allEnrollmentsLoading } = useQuery({
    queryKey: ['all-enrollments', ledgerSkip],
    queryFn: () => enrollmentService.list({ limit: LEDGER_LIMIT, skip: ledgerSkip }),
  });

  const { data: transferClassesRes } = useQuery({
    queryKey: ['academic-classes', currentEnrollment?.academicYear],
    queryFn: () => classesService.listClasses(currentEnrollment!.academicYear),
    enabled: Boolean(currentEnrollment) && showTransferModal,
  });

  const currentStudentId =
    resolveStudent(currentEnrollment?.studentId)?._id ??
    (typeof currentEnrollment?.studentId === 'string' ? currentEnrollment.studentId : undefined);

  const { data: studentEnrollmentsRes } = useQuery({
    queryKey: ['student-enrollments', currentStudentId],
    queryFn: () => enrollmentService.getByStudentId(currentStudentId!),
    enabled: Boolean(currentEnrollment) && Boolean(currentStudentId),
  });

  const students: Student[] = studentsRes?.data?.data?.students ?? [];
  const ledgerStudents: Student[] = ledgerStudentsRes?.data?.data?.students ?? [];
  const classes: AcademicClass[] = classesRes?.data?.data ?? [];
  const allEnrollments: EnrollmentWithBalance[] = allEnrollmentsRes?.data?.data ?? [];
  const studentEnrollments: EnrollmentWithBalance[] = studentEnrollmentsRes?.data?.data ?? [];

  const currentClassObj = resolveClass(currentEnrollment?.academicClassId);
  const transferClasses: AcademicClass[] = (transferClassesRes?.data?.data ?? []).filter(
    (c) => c._id !== currentClassObj?._id
  );

  const {
    register: regConcession,
    handleSubmit: hsConcession,
    setValue: setConcessionValue,
    reset: resetConcession,
    formState: { errors: cErrors },
  } = useForm<ConcessionForm>({
    resolver: zodResolver(concessionSchema),
    defaultValues: { concessionType: 'PERCENTAGE' },
  });

  const enrollMutation = useMutation({
    mutationFn: () => {
      if (!selectedStudent || !selectedClass) {
        throw new Error('Select a student and class');
      }
      return enrollmentService.enroll({
        studentId: selectedStudent._id,
        academicClassId: selectedClass._id,
      });
    },
    onSuccess: (res) => {
      const created = res.data?.data;
      toast.success('Student enrolled successfully');
      qc.invalidateQueries({ queryKey: ['all-enrollments'] });
      qc.invalidateQueries({ queryKey: ['student-enrollments'] });
      setShowEnrollForm(false);
      setSelectedStudent(null);
      setSelectedClass(null);
      setStudentSearch('');
      if (created?._id) {
        enrollmentService
          .getById(created._id)
          .then((r) => {
            if (r.data?.data) setCurrentEnrollment(r.data.data);
          })
          .catch(() => {
            setCurrentEnrollment(created);
          });
      }
    },
    onError: (err: unknown) => toast.error(getApiErrorMessage(err, 'Enrollment failed')),
  });

  const concessionMutation = useMutation({
    mutationFn: (d: ConcessionForm) => enrollmentService.applyConcession(currentEnrollment!._id, d),
    onSuccess: () => {
      toast.success('Concession applied successfully');
      qc.invalidateQueries({ queryKey: ['all-enrollments'] });
      qc.invalidateQueries({ queryKey: ['student-enrollments'] });
      setShowConcessionForm(false);
      resetConcession();
      if (currentEnrollment?._id) {
        enrollmentService.getById(currentEnrollment._id).then((r) => {
          if (r.data?.data) setCurrentEnrollment(r.data.data);
        });
      }
    },
    onError: (err: unknown) => toast.error(getApiErrorMessage(err, 'Failed to apply concession')),
  });

  const transferMutation = useMutation({
    mutationFn: () =>
      enrollmentService.transfer(currentEnrollment!._id, {
        targetClassId: transferTargetClassId,
        reason: transferReason.trim() || undefined,
        ...(changeConcession
          ? {
              concessionType: transferConcessionType,
              concessionValue: transferConcessionType === 'NONE' ? 0 : parseFloat(transferConcessionValue) || 0,
            }
          : {}),
      }),
    onSuccess: (res) => {
      const newEnr = res.data?.data?.newEnrollment;
      toast.success('Course transfer completed');
      qc.invalidateQueries({ queryKey: ['all-enrollments'] });
      qc.invalidateQueries({ queryKey: ['student-enrollments'] });
      setShowTransferModal(false);
      setTransferTargetClassId('');
      setTransferReason('');
      setChangeConcession(false);
      if (newEnr?._id) {
        enrollmentService.getById(newEnr._id).then((r) => {
          if (r.data?.data) setCurrentEnrollment(r.data.data);
        });
      }
    },
    onError: (err: unknown) => toast.error(getApiErrorMessage(err, 'Transfer failed')),
  });

  const openStudentLookup = async (student: Student) => {
    try {
      const res = await enrollmentService.getByStudentId(student._id);
      const list = res.data?.data ?? [];
      if (list.length === 0) {
        toast.error('No enrollments found for this student');
        return;
      }
      const ongoing = list.find((en) => en.status === 'ONGOING') ?? list[0];
      setCurrentEnrollment(ongoing);
      setLedgerSearch('');
    } catch {
      toast.error('Failed to load student enrollments');
    }
  };

  useEffect(() => {
    if (currentEnrollment) {
      setTopBar({
        title: 'Enrollment Details',
        subtitle: `${formatClassLabel(currentEnrollment.academicClassId, currentEnrollment._id)} · ${currentEnrollment.academicYear}`,
        actions: (
          <div className="flex items-center gap-2">
            <M3Button variant="outlined" size="sm" onClick={() => setCurrentEnrollment(null)}>
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Enrollments</span>
            </M3Button>
            {canTransfer && currentEnrollment.status === 'ONGOING' && (
              <M3Button
                variant="tonal"
                size="sm"
                onClick={() => {
                  setShowTransferModal(true);
                  setTransferTargetClassId('');
                  setTransferReason('');
                  setTransferConcessionType(currentEnrollment.concessionType || 'NONE');
                  setTransferConcessionValue(String(currentEnrollment.concessionValue || 0));
                  setChangeConcession(false);
                }}
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Transfer</span>
              </M3Button>
            )}
          </div>
        ),
      });
    } else {
      setTopBar({
        title: 'Enrollments',
        subtitle: 'Manage class placements, fee concessions, and course transfers',
        actions: canCreate ? (
          <M3Button variant="filled" size="sm" onClick={() => setShowEnrollForm(true)}>
            <Plus className="w-4 h-4" />
            <span>New Enrollment</span>
          </M3Button>
        ) : undefined,
      });
    }
  }, [setTopBar, currentEnrollment, canCreate, canTransfer]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  const detailStudent = resolveStudent(currentEnrollment?.studentId);
  const detailStatus = currentEnrollment ? STATUS_BADGE[currentEnrollment.status] : STATUS_BADGE.ONGOING;
  const detailPaid = currentEnrollment
    ? currentEnrollment.netFee - (currentEnrollment.outstandingBalance ?? 0)
    : 0;

  return (
    <div className="space-y-4">
      {!currentEnrollment ? (
        <>
          {/* Student Search Toolbar */}
          <M3Card variant="outlined" className="p-3.5">
            <div className="relative">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Search student by name or admission number to jump to their enrollment..."
                className="w-full h-10 pl-10 pr-9 rounded-full bg-surface-container border border-outline-variant/60 text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              {ledgerSearch && (
                <button
                  type="button"
                  onClick={() => setLedgerSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full text-on-surface-variant hover:bg-surface-container-high cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {dLedgerSearch.length >= 2 && (
                <div className="absolute left-0 right-0 top-full mt-2 z-20 rounded-2xl bg-surface-container-lowest border border-outline-variant shadow-lg overflow-hidden">
                  {ledgerSearchLoading ? (
                    <div className="p-4 text-center text-xs text-on-surface-variant">
                      Searching students...
                    </div>
                  ) : ledgerStudents.length === 0 ? (
                    <div className="p-4 text-center text-xs text-on-surface-variant">
                      No matching students found
                    </div>
                  ) : (
                    <div className="divide-y divide-outline-variant/50">
                      {ledgerStudents.map((s) => (
                        <button
                          key={s._id}
                          type="button"
                          onClick={() => openStudentLookup(s)}
                          className="w-full px-4 py-3 text-left flex items-center gap-3 hover:bg-surface-container transition-colors cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-xs shrink-0">
                            {s.firstName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-on-surface truncate">
                              {s.firstName} {s.lastName}
                            </div>
                            <div className="text-xs text-on-surface-variant font-mono">
                              {s.admissionNumber} · {s.phone}
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-primary shrink-0">
                            Open →
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </M3Card>

          {/* Enrollments Directory Card */}
          <M3Card variant="elevated" className="overflow-hidden">
            {allEnrollmentsLoading ? (
              <div className="p-4 space-y-3">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="h-14 rounded-xl bg-surface-container animate-pulse" />
                ))}
              </div>
            ) : allEnrollments.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  type="enrollments"
                  title="No enrollments recorded"
                  description="Enroll a student into an active academic class to generate their fee schedule."
                  action={
                    canCreate ? (
                      <M3Button variant="filled" size="sm" onClick={() => setShowEnrollForm(true)}>
                        <Plus className="w-4 h-4" />
                        <span>New Enrollment</span>
                      </M3Button>
                    ) : undefined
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
                        <th className="py-3 px-3">Class &amp; Program</th>
                        <th className="py-3 px-3">Year</th>
                        <th className="py-3 px-3 text-right">Net Fee</th>
                        <th className="py-3 px-3 text-right">Paid</th>
                        <th className="py-3 px-3 text-right">Balance</th>
                        <th className="py-3 px-3">Status</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/45 text-sm">
                      {allEnrollments.map((enrollment) => {
                        const student = resolveStudent(enrollment.studentId);
                        const outstanding = enrollment.outstandingBalance ?? 0;
                        const paid = enrollment.netFee - outstanding;
                        const statusBadge = STATUS_BADGE[enrollment.status];
                        const initials = student
                          ? `${student.firstName.charAt(0)}${student.lastName?.charAt(0) ?? ''}`.toUpperCase()
                          : '?';

                        return (
                          <tr
                            key={enrollment._id}
                            onClick={() => setCurrentEnrollment(enrollment)}
                            className="hover:bg-surface-container-low/70 transition-colors cursor-pointer"
                          >
                            <td className="py-3 px-4 max-w-[210px]">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-xs shrink-0">
                                  {initials}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-on-surface truncate">
                                    {student ? `${student.firstName} ${student.lastName}` : '—'}
                                  </div>
                                  <div className="text-[11px] font-mono text-on-surface-variant">
                                    {student?.admissionNumber || '—'}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 max-w-[240px]">
                              <div className="text-xs font-medium text-on-surface truncate">
                                <TruncatedText text={formatClassLabel(enrollment.academicClassId, enrollment._id)} />
                              </div>
                            </td>
                            <td className="py-3 px-3 text-xs font-medium text-on-surface-variant whitespace-nowrap">
                              {enrollment.academicYear}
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
                              {formatCurrency(outstanding)}
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${statusBadge.cls}`}
                              >
                                {statusBadge.label}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <M3Button
                                variant="tonal"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCurrentEnrollment(enrollment);
                                }}
                              >
                                Details
                              </M3Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-outline-variant/50">
                  {allEnrollments.map((enrollment) => {
                    const student = resolveStudent(enrollment.studentId);
                    const outstanding = enrollment.outstandingBalance ?? 0;
                    const paid = enrollment.netFee - outstanding;
                    const statusBadge = STATUS_BADGE[enrollment.status];

                    return (
                      <div
                        key={enrollment._id}
                        onClick={() => setCurrentEnrollment(enrollment)}
                        className="p-4 space-y-3 active:bg-surface-container transition-colors cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-on-surface truncate">
                              {student ? `${student.firstName} ${student.lastName}` : '—'}
                            </div>
                            <div className="text-xs text-on-surface-variant font-mono mt-0.5">
                              {student?.admissionNumber || '—'} · {enrollment.academicYear}
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${statusBadge.cls}`}
                          >
                            {statusBadge.label}
                          </span>
                        </div>

                        <div className="text-xs font-medium text-on-surface-variant truncate">
                          {formatClassLabel(enrollment.academicClassId, enrollment._id)}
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
                              Balance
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
                      </div>
                    );
                  })}
                </div>

                {/* Pagination Footer */}
                <div className="px-4 py-3 border-t border-outline-variant/50 bg-surface-container-low/50 flex items-center justify-between gap-2">
                  <M3Button
                    variant="outlined"
                    size="sm"
                    disabled={ledgerSkip === 0}
                    onClick={() => setLedgerSkip((s) => Math.max(0, s - LEDGER_LIMIT))}
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Previous</span>
                  </M3Button>
                  <span className="text-xs font-semibold text-on-surface-variant tabular-nums">
                    Page {Math.floor(ledgerSkip / LEDGER_LIMIT) + 1}
                  </span>
                  <M3Button
                    variant="outlined"
                    size="sm"
                    disabled={allEnrollments.length < LEDGER_LIMIT}
                    onClick={() => setLedgerSkip((s) => s + LEDGER_LIMIT)}
                  >
                    <span>Next</span>
                    <ChevronRight className="w-4 h-4" />
                  </M3Button>
                </div>
              </>
            )}
          </M3Card>
        </>
      ) : (
        /* Enrollment Detail View */
        <div className="space-y-4">
          <M3Card variant="elevated" className="p-5 space-y-5">
            {/* Detail Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-outline-variant/50">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-on-surface">
                    {formatClassLabel(currentEnrollment.academicClassId, currentEnrollment._id)}
                  </h2>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${detailStatus.cls}`}
                  >
                    {detailStatus.label}
                  </span>
                </div>
                <p className="text-xs text-on-surface-variant">
                  Academic Year <strong className="text-on-surface">{currentEnrollment.academicYear}</strong> ·
                  Enrolled <strong className="text-on-surface">{safeFormatDate(currentEnrollment.createdAt)}</strong> ·
                  <span className="font-mono ml-1">ID: {currentEnrollment._id.slice(-8)}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {detailStudent?._id && (
                  <M3Button
                    variant="tonal"
                    size="sm"
                    onClick={() =>
                      navigate(`/ledger?studentId=${detailStudent._id}&enrollmentId=${currentEnrollment._id}`)
                    }
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Open Ledger</span>
                  </M3Button>
                )}
                {canConcession &&
                  currentEnrollment.status === 'ONGOING' &&
                  currentEnrollment.concessionType === 'NONE' && (
                    <M3Button variant="outlined" size="sm" onClick={() => setShowConcessionForm(true)}>
                      <Tag className="w-3.5 h-3.5" />
                      <span>Apply Concession</span>
                    </M3Button>
                  )}
              </div>
            </div>

            {/* Student Summary Card */}
            {detailStudent && (
              <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-surface-container border border-outline-variant/40">
                <div className="w-11 h-11 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-base shrink-0">
                  {detailStudent.firstName.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-on-surface truncate">
                    {detailStudent.firstName} {detailStudent.lastName}
                  </div>
                  <div className="text-xs text-on-surface-variant font-mono">
                    {detailStudent.admissionNumber} · {detailStudent.phone}
                  </div>
                </div>
                <M3Button
                  variant="text"
                  size="sm"
                  onClick={() => navigate(`/students/${detailStudent._id}/edit`)}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Profile</span>
                </M3Button>
              </div>
            )}

            {/* Fee Breakdown Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                {
                  label: 'Base Fee',
                  value: formatCurrency(currentEnrollment.totalFee),
                  toneCls: 'text-on-surface',
                },
                {
                  label: 'Concession',
                  value: `- ${formatCurrency(currentEnrollment.totalFee - currentEnrollment.netFee)}`,
                  toneCls: 'text-on-surface-variant',
                },
                {
                  label: 'Final Net Fee',
                  value: formatCurrency(currentEnrollment.netFee),
                  toneCls: 'text-primary',
                },
                {
                  label: 'Total Paid',
                  value: formatCurrency(detailPaid),
                  toneCls: 'text-tertiary',
                },
                {
                  label: 'Balance Due',
                  value: formatCurrency(currentEnrollment.outstandingBalance ?? 0),
                  toneCls:
                    (currentEnrollment.outstandingBalance ?? 0) > 0 ? 'text-error' : 'text-on-surface-variant',
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/50"
                >
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    {item.label}
                  </div>
                  <div className={`text-lg font-bold tabular-nums mt-1 ${item.toneCls}`}>
                    {item.value}
                  </div>
                </div>
              ))}
            </div>

            {/* Active Concession Banner */}
            {currentEnrollment.concessionType !== 'NONE' && (
              <div className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-secondary-container/70 text-on-secondary-container text-sm">
                <Tag className="w-4 h-4 shrink-0" />
                <div>
                  <span className="font-semibold">Concession Applied:</span>{' '}
                  {currentEnrollment.concessionType === 'PERCENTAGE'
                    ? `${currentEnrollment.concessionValue}% discount`
                    : `Flat ${formatCurrency(currentEnrollment.concessionValue)} discount`}
                </div>
              </div>
            )}
          </M3Card>

          {/* Student Enrollment History */}
          {studentEnrollments.length > 0 && (
            <M3Card variant="elevated" className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-on-surface">Student Enrollment History</h3>
                <span className="text-xs text-on-surface-variant">
                  {studentEnrollments.length} record{studentEnrollments.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="space-y-2">
                {studentEnrollments.map((en) => {
                  const isSelected = en._id === currentEnrollment._id;
                  const badge = STATUS_BADGE[en.status];
                  return (
                    <button
                      key={en._id}
                      type="button"
                      onClick={() => setCurrentEnrollment(en)}
                      className={`w-full p-3.5 rounded-2xl border text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-primary-container/35 border-primary/40'
                          : 'bg-surface-container-low border-outline-variant/50 hover:bg-surface-container'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-on-surface truncate">
                          {formatClassLabel(en.academicClassId, en._id)}
                        </div>
                        <div className="text-xs text-on-surface-variant mt-0.5">
                          {en.academicYear} · Net {formatCurrency(en.netFee)}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </M3Card>
          )}
        </div>
      )}

      {/* New Enrollment Sheet */}
      <M3BottomSheet
        open={showEnrollForm}
        onClose={() => {
          setShowEnrollForm(false);
          setSelectedStudent(null);
          setSelectedClass(null);
          setStudentSearch('');
        }}
        title="New Enrollment"
        subtitle="Select a student and assign them to an active class"
      >
        <div className="space-y-4">
          {/* Step 1: Student Search */}
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Student *
            </label>
            {selectedStudent ? (
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-surface-container border border-outline-variant/60">
                <div className="w-9 h-9 rounded-full bg-primary text-on-primary flex items-center justify-center font-bold text-sm shrink-0">
                  {selectedStudent.firstName.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-on-surface truncate">
                    {selectedStudent.firstName} {selectedStudent.lastName}
                  </div>
                  <div className="text-xs text-on-surface-variant font-mono">
                    {selectedStudent.admissionNumber} · {selectedStudent.phone}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStudent(null);
                    setSelectedClass(null);
                    setStudentSearch('');
                  }}
                  className="p-1.5 rounded-full text-on-surface-variant hover:bg-surface-container-high cursor-pointer"
                  aria-label="Remove selected student"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div>
                <div className="relative">
                  <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    autoFocus
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search by name or admission number..."
                    className="w-full h-10 pl-10 pr-4 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary"
                  />
                </div>
                {dStudentSearch.length >= 2 && (
                  <div className="mt-2 rounded-2xl border border-outline-variant/80 bg-surface-container-lowest overflow-hidden divide-y divide-outline-variant/50 max-h-56 overflow-y-auto">
                    {sLoading ? (
                      <div className="p-3 text-center text-xs text-on-surface-variant">Searching...</div>
                    ) : students.length === 0 ? (
                      <div className="p-3 text-center text-xs text-on-surface-variant">No students found</div>
                    ) : (
                      students.map((s) => (
                        <button
                          key={s._id}
                          type="button"
                          onClick={() => {
                            setSelectedStudent(s);
                            setStudentSearch('');
                          }}
                          className="w-full px-3.5 py-2.5 text-left flex items-center gap-3 hover:bg-surface-container transition-colors cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded-full bg-surface-container-high text-on-surface flex items-center justify-center font-semibold text-xs shrink-0">
                            {s.firstName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-on-surface truncate">
                              {s.firstName} {s.lastName}
                            </div>
                            <div className="text-xs text-on-surface-variant font-mono">
                              {s.admissionNumber} · {s.phone}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Step 2: Academic Year & Class */}
          {selectedStudent && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Academic Year *
                </label>
                <input
                  value={enrollYear}
                  onChange={(e) => {
                    setEnrollYear(e.target.value);
                    setSelectedClass(null);
                  }}
                  placeholder="e.g. 2026-27"
                  className="w-full h-10 px-3.5 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Academic Class *
                </label>
                <select
                  value={selectedClass?._id ?? ''}
                  onChange={(e) => {
                    const cls = classes.find((c) => c._id === e.target.value);
                    setSelectedClass(cls ?? null);
                  }}
                  className="w-full h-10 px-3 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
                >
                  <option value="">— Select a class —</option>
                  {classes.map((c) => {
                    const isExpired = Boolean(c.accountSummary?.isExpired);
                    return (
                      <option key={c._id} value={c._id} disabled={isExpired}>
                        {formatClassLabel(c)} — {formatCurrency(c.totalFee)}
                        {isExpired ? ' (Expired)' : ''}
                      </option>
                    );
                  })}
                </select>
                {classes.length === 0 && enrollYear.length >= 6 && (
                  <p className="text-xs text-error mt-1">
                    No active classes found for {enrollYear}. Create classes first.
                  </p>
                )}
              </div>

              {selectedClass && (
                <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/60 space-y-2 text-xs">
                  <div className="font-bold text-on-surface">Fee Structure Preview</div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-on-surface-variant">Total Fee: </span>
                      <strong className="text-on-surface">{formatCurrency(selectedClass.totalFee)}</strong>
                    </div>
                    <div>
                      <span className="text-on-surface-variant">Installments: </span>
                      <strong className="text-on-surface">{selectedClass.installmentPlan.length}</strong>
                    </div>
                  </div>
                  <div className="space-y-1 pt-1 border-t border-outline-variant/40">
                    {selectedClass.installmentPlan.map((ip) => (
                      <div key={ip.installmentNo} className="flex justify-between text-on-surface-variant">
                        <span>Installment {ip.installmentNo}</span>
                        <span className="font-medium text-on-surface">
                          {formatCurrency(ip.amount)} · due {safeFormatDate(ip.dueDate)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <M3Button
              variant="text"
              onClick={() => {
                setShowEnrollForm(false);
                setSelectedStudent(null);
                setSelectedClass(null);
              }}
            >
              Cancel
            </M3Button>
            <M3Button
              variant="filled"
              disabled={!selectedStudent || !selectedClass || enrollMutation.isPending}
              onClick={() => enrollMutation.mutate()}
            >
              {enrollMutation.isPending ? 'Enrolling...' : 'Enroll Student'}
            </M3Button>
          </div>
        </div>
      </M3BottomSheet>

      {/* Transfer Course Sheet */}
      <M3BottomSheet
        open={showTransferModal && Boolean(currentEnrollment)}
        onClose={() => {
          setShowTransferModal(false);
          setTransferTargetClassId('');
          setTransferReason('');
        }}
        title="Transfer Course"
        subtitle="Move student to another class while carrying over paid fees"
      >
        {currentEnrollment && (
          <div className="space-y-4">
            {/* Current Class Card */}
            <div className="p-3.5 rounded-2xl bg-error-container/40 border border-error/20 text-xs space-y-1">
              <div className="font-bold text-error">Current Enrollment (Will Be Cancelled)</div>
              <div className="text-on-surface font-medium">
                {formatClassLabel(currentEnrollment.academicClassId, currentEnrollment._id)} ·{' '}
                {currentEnrollment.academicYear}
              </div>
              <div className="flex items-center gap-4 pt-1">
                <span>
                  Net Fee: <strong>{formatCurrency(currentEnrollment.netFee)}</strong>
                </span>
                <span>
                  Carried Over:{' '}
                  <strong className="text-tertiary">
                    {formatCurrency(currentEnrollment.netFee - (currentEnrollment.outstandingBalance ?? 0))}
                  </strong>
                </span>
              </div>
            </div>

            {/* Target Class Select */}
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Target Class *
              </label>
              <select
                value={transferTargetClassId}
                onChange={(e) => setTransferTargetClassId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
              >
                <option value="">— Select target class —</option>
                {transferClasses.map((c) => {
                  const isExpired = Boolean(c.accountSummary?.isExpired);
                  return (
                    <option key={c._id} value={c._id} disabled={isExpired}>
                      {formatClassLabel(c)} · {formatCurrency(c.totalFee)}
                      {isExpired ? ' (Expired)' : ''}
                    </option>
                  );
                })}
              </select>
              {transferClasses.length === 0 && (
                <p className="text-xs text-error mt-1">
                  No other active classes found for {currentEnrollment.academicYear}.
                </p>
              )}
            </div>

            {/* Carry-over Summary */}
            {transferTargetClassId &&
              (() => {
                const targetCls = transferClasses.find((c) => c._id === transferTargetClassId);
                if (!targetCls) return null;

                const alreadyPaid = currentEnrollment.netFee - (currentEnrollment.outstandingBalance ?? 0);
                const cType: ConcessionType = changeConcession
                  ? transferConcessionType
                  : currentEnrollment.concessionType || 'NONE';
                const cVal = parseFloat(
                  changeConcession ? transferConcessionValue : String(currentEnrollment.concessionValue || 0)
                ) || 0;

                const newConcessionAmount =
                  cType === 'PERCENTAGE'
                    ? (targetCls.totalFee * cVal) / 100
                    : cType === 'FLAT'
                    ? cVal
                    : 0;
                const newNetFee = targetCls.totalFee - newConcessionAmount;
                const newOutstanding = Math.max(0, newNetFee - alreadyPaid);

                return (
                  <div className="p-3.5 rounded-2xl bg-primary-container/35 border border-primary/20 text-xs space-y-2">
                    <div className="font-bold text-primary">Transfer Preview</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-on-surface-variant">New Class Fee: </span>
                        <strong>{formatCurrency(targetCls.totalFee)}</strong>
                      </div>
                      <div>
                        <span className="text-on-surface-variant">Carried Over: </span>
                        <strong className="text-tertiary">{formatCurrency(alreadyPaid)}</strong>
                      </div>
                      <div>
                        <span className="text-on-surface-variant">Concession: </span>
                        <strong>-{formatCurrency(newConcessionAmount)}</strong>
                      </div>
                      <div>
                        <span className="text-on-surface-variant">New Net Fee: </span>
                        <strong>{formatCurrency(newNetFee)}</strong>
                      </div>
                    </div>
                    <div className="pt-2 border-t border-primary/15 flex items-center justify-between">
                      <span className="text-on-surface-variant font-medium">New Balance After Transfer</span>
                      <strong className={`text-sm tabular-nums ${newOutstanding > 0 ? 'text-error' : 'text-tertiary'}`}>
                        {formatCurrency(newOutstanding)}
                      </strong>
                    </div>
                  </div>
                );
              })()}

            {/* Concession Override Toggle */}
            <div
              className={`p-3.5 rounded-2xl border transition-colors ${
                changeConcession
                  ? 'bg-primary-container/20 border-primary/40'
                  : 'bg-surface-container-low border-outline-variant/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-on-surface">
                  <Tag className="w-3.5 h-3.5 text-primary" />
                  <span>Concession / Discount</span>
                </div>
                <button
                  type="button"
                  onClick={() => setChangeConcession((prev) => !prev)}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                    changeConcession
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-high text-on-surface-variant'
                  }`}
                >
                  {changeConcession ? 'Customizing' : 'Modify'}
                </button>
              </div>

              {!changeConcession ? (
                <p className="text-xs text-on-surface-variant mt-2">
                  Current:{' '}
                  <strong className="text-on-surface">
                    {currentEnrollment.concessionType === 'NONE'
                      ? 'None'
                      : `${currentEnrollment.concessionType} (${currentEnrollment.concessionValue}${
                          currentEnrollment.concessionType === 'PERCENTAGE' ? '%' : '₹'
                        })`}
                  </strong>{' '}
                  — carried into target class by default.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                      New Type
                    </label>
                    <select
                      value={transferConcessionType}
                      onChange={(e) => setTransferConcessionType(e.target.value as ConcessionType)}
                      className="w-full h-9 px-2.5 rounded-xl bg-surface-container border border-outline-variant text-xs text-on-surface"
                    >
                      <option value="NONE">None</option>
                      <option value="PERCENTAGE">Percentage (%)</option>
                      <option value="FLAT">Flat Amount (₹)</option>
                    </select>
                  </div>
                  {transferConcessionType !== 'NONE' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                        Value
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={transferConcessionValue}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9.]/g, '');
                          const parts = raw.split('.');
                          const cleaned = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : raw;
                          setTransferConcessionValue(cleaned);
                        }}
                        placeholder="0"
                        className="w-full h-9 px-3 rounded-xl bg-surface-container border border-outline-variant text-xs text-on-surface"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Reason */}
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Reason for Transfer (optional)
              </label>
              <textarea
                rows={2}
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                placeholder="e.g. Batch upgrade or wrong class selected during admission..."
                className="w-full p-3 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary resize-none"
              />
            </div>

            {/* Irreversible Warning */}
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-error-container/35 text-on-error-container text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                <strong>This action is irreversible.</strong> The current enrollment will be permanently cancelled
                and replaced with a new enrollment in the target class.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <M3Button
                variant="text"
                onClick={() => {
                  setShowTransferModal(false);
                  setTransferTargetClassId('');
                  setTransferReason('');
                }}
              >
                Cancel
              </M3Button>
              <M3Button
                variant="filled"
                disabled={!transferTargetClassId || transferMutation.isPending}
                onClick={() => transferMutation.mutate()}
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>{transferMutation.isPending ? 'Transferring...' : 'Confirm Transfer'}</span>
              </M3Button>
            </div>
          </div>
        )}
      </M3BottomSheet>

      {/* Apply Concession Sheet */}
      <M3BottomSheet
        open={showConcessionForm}
        onClose={() => {
          setShowConcessionForm(false);
          resetConcession();
        }}
        title="Apply Concession"
        subtitle="Add a percentage or flat fee discount to this enrollment"
      >
        <form onSubmit={hsConcession((d) => concessionMutation.mutate(d))} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Concession Type *
            </label>
            <select
              {...regConcession('concessionType')}
              className="w-full h-10 px-3 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            >
              <option value="PERCENTAGE">Percentage (%)</option>
              <option value="FLAT">Flat Amount (₹)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Value *
            </label>
            <input
              type="text"
              inputMode="numeric"
              placeholder="e.g. 10 for 10% or 5000 for ₹5000"
              {...regConcession('concessionValue')}
              onChange={(e) => {
                const val = e.target.value.replace(/[^0-9.]/g, '');
                const parts = val.split('.');
                const cleaned = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : val;
                e.target.value = cleaned;
                setConcessionValue('concessionValue', cleaned === '' ? Number.NaN : Number(cleaned), {
                  shouldValidate: true,
                });
              }}
              className={`w-full h-10 px-3.5 rounded-xl bg-surface-container border text-sm text-on-surface focus:outline-none focus:border-primary ${
                cErrors.concessionValue ? 'border-error' : 'border-outline-variant'
              }`}
            />
            {cErrors.concessionValue && (
              <p className="text-xs text-error mt-1">{cErrors.concessionValue.message}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
              Reason (optional)
            </label>
            <textarea
              {...regConcession('reason')}
              rows={3}
              placeholder="Optional note explaining this concession..."
              className={`w-full p-3 rounded-xl bg-surface-container border text-sm text-on-surface focus:outline-none focus:border-primary resize-none ${
                cErrors.reason ? 'border-error' : 'border-outline-variant'
              }`}
            />
            {cErrors.reason && <p className="text-xs text-error mt-1">{cErrors.reason.message}</p>}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <M3Button
              variant="text"
              type="button"
              onClick={() => {
                setShowConcessionForm(false);
                resetConcession();
              }}
            >
              Cancel
            </M3Button>
            <M3Button variant="filled" type="submit" disabled={concessionMutation.isPending}>
              {concessionMutation.isPending ? 'Applying...' : 'Apply Concession'}
            </M3Button>
          </div>
        </form>
      </M3BottomSheet>
    </div>
  );
}
