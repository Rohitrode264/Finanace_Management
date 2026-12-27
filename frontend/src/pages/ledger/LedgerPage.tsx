import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { useReactToPrint } from 'react-to-print';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import {
  AlertTriangle,
  ArrowRight,
  CreditCard,
  Download,
  Info,
  Printer,
  Receipt as ReceiptIcon,
  Search,
  Tag,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { M3BottomSheet, M3Button, M3Card, M3Chip } from '../../components/m3/M3Components';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { TruncatedText } from '../../components/ui/TruncatedText';
import { ProfessionalReceipt } from '../../components/receipts/ProfessionalReceipt';
import { useTopBarStore } from '../../store/topBarStore';
import { useDebounce } from '../../hooks/useDebounce';
import { usePermission } from '../../hooks/usePermission';
import { studentsService } from '../../api/services/students.service';
import { enrollmentService } from '../../api/services/enrollment.service';
import { paymentService } from '../../api/services/payment.service';
import { classesService } from '../../api/services/classes.service';
import apiClient from '../../api/client';
import { formatCurrency } from '../../utils/currency';
import { RECEIPT_PAGE_STYLE } from '../../utils/printConfig';
import type {
  AcademicClass,
  ApiResponse,
  ClassTemplate,
  Enrollment,
  EnrollmentStatus,
  LedgerEntry,
  Payment,
  Receipt,
  Student,
} from '../../types';

type EnrollmentWithBalance = Enrollment & { outstandingBalance?: number };

type PopulatedLedgerEntry = LedgerEntry & {
  createdBy?: { _id?: string; name?: string } | string;
};

interface ReceiptPreviewData {
  receipt: Receipt;
  payment: Payment;
  enrollment: Enrollment;
  student: Student;
  academicClass: AcademicClass;
}

const ENROLLMENT_STATUS_BADGE: Record<EnrollmentStatus, { label: string; cls: string }> = {
  ONGOING: { label: 'Ongoing', cls: 'bg-tertiary-container text-on-tertiary-container' },
  COMPLETED: { label: 'Completed', cls: 'bg-primary-container text-on-primary-container' },
  CANCELLED: { label: 'Cancelled', cls: 'bg-error-container text-on-error-container' },
};

const REFERENCE_BADGE: Record<LedgerEntry['referenceType'], string> = {
  PAYMENT: 'bg-tertiary-container text-on-tertiary-container',
  CONCESSION: 'bg-secondary-container text-on-secondary-container',
  CANCELLATION: 'bg-error-container text-on-error-container',
  ADJUSTMENT: 'bg-surface-container-high text-on-surface-variant',
};

function resolveClass(classRef: AcademicClass | string | null | undefined): AcademicClass | null {
  if (!classRef || typeof classRef === 'string') return null;
  return classRef;
}

function formatCourseTitle(classRef: AcademicClass | string | null | undefined, fallbackId?: string): string {
  const cls = resolveClass(classRef);
  if (!cls) return fallbackId ? `Enrollment #${fallbackId.slice(-6)}` : 'Course Details';
  const tpl = typeof cls.templateId === 'object' ? (cls.templateId as ClassTemplate) : null;
  if (tpl) {
    return `Class ${tpl.grade}${tpl.stream ? ` · ${tpl.stream}` : ''}${tpl.board ? ` (${tpl.board})` : ''} — Sec ${cls.section}`;
  }
  return `Sec ${cls.section}`;
}

function getActorName(createdBy: PopulatedLedgerEntry['createdBy']): string {
  if (!createdBy) return 'System';
  if (typeof createdBy === 'string') return createdBy;
  return createdBy.name || 'System';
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

export function LedgerPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const studentIdParam = searchParams.get('studentId');
  const enrollmentIdParam = searchParams.get('enrollmentId');

  const [search, setSearch] = useState('');
  const dSearch = useDebounce(search, 250);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [selectedEnrollment, setSelectedEnrollment] = useState<EnrollmentWithBalance | null>(null);
  const [entryFilter, setEntryFilter] = useState<'ALL' | LedgerEntry['referenceType']>('ALL');

  const [showConcessionModal, setShowConcessionModal] = useState(false);
  const [concessionType, setConcessionType] = useState<'PERCENTAGE' | 'FLAT'>('PERCENTAGE');
  const [concessionValue, setConcessionValue] = useState('');
  const [concessionReason, setConcessionReason] = useState('');

  // Deletion Double-Confirmation State
  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(null);
  const [deletePhase, setDeletePhase] = useState<0 | 1 | 2>(0);

  // Receipt Modal State
  const [showReceipt, setShowReceipt] = useState(false);
  const [loadingReceiptId, setLoadingReceiptId] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [receiptData, setReceiptData] = useState<ReceiptPreviewData | null>(null);
  const receiptRef = useRef<HTMLDivElement>(null);
  const deepLinkStudentRef = useRef(false);
  const deepLinkEnrollmentRef = useRef(false);

  const canConcession = usePermission('APPLY_CONCESSION');
  const canDeletePayment = usePermission('DELETE_PAYMENT');

  const handlePrint = useReactToPrint({
    contentRef: receiptRef,
    documentTitle: receiptData?.receipt?.receiptNumber
      ? `Receipt_${receiptData.receipt.receiptNumber}`
      : 'Receipt_NCP',
    pageStyle: RECEIPT_PAGE_STYLE,
  });

  useEffect(() => {
    if (!studentIdParam || deepLinkStudentRef.current) return;
    deepLinkStudentRef.current = true;
    studentsService
      .getById(studentIdParam)
      .then((res) => {
        if (res.data?.data) setSelectedStudent(res.data.data);
      })
      .catch(() => {
        /* ignore invalid student query */
      });
  }, [studentIdParam]);

  useEffect(() => {
    if (!enrollmentIdParam || deepLinkEnrollmentRef.current) return;
    deepLinkEnrollmentRef.current = true;
    enrollmentService
      .getById(enrollmentIdParam)
      .then((res) => {
        if (res.data?.data) setSelectedEnrollment(res.data.data);
      })
      .catch(() => {
        /* ignore invalid enrollment query */
      });
  }, [enrollmentIdParam]);

  const { data: studentsRes, isFetching: searching } = useQuery({
    queryKey: ['ledger-students-search', dSearch],
    queryFn: () => studentsService.list({ search: dSearch || undefined, limit: 10 }),
    enabled: dSearch.length >= 2,
  });
  const students: Student[] = studentsRes?.data?.data?.students ?? [];

  const { data: enrollmentsRes, isLoading: loadingEnrollments } = useQuery({
    queryKey: ['student-enrollments', selectedStudent?._id],
    queryFn: () => enrollmentService.getByStudentId(selectedStudent!._id),
    enabled: Boolean(selectedStudent),
  });
  const enrollments: EnrollmentWithBalance[] = enrollmentsRes?.data?.data ?? [];

  const { data: ledgerRes, isLoading: loadingLedger } = useQuery({
    queryKey: ['enrollment-ledger', selectedEnrollment?._id],
    queryFn: () => enrollmentService.getLedger(selectedEnrollment!._id),
    enabled: Boolean(selectedEnrollment),
  });

  const ledger: PopulatedLedgerEntry[] = useMemo(
    () => (ledgerRes?.data?.data?.ledger as PopulatedLedgerEntry[] | undefined) ?? [],
    [ledgerRes?.data?.data?.ledger]
  );
  const balance: number = ledgerRes?.data?.data?.outstandingBalance ?? selectedEnrollment?.outstandingBalance ?? 0;

  const filteredLedger = useMemo(() => {
    if (entryFilter === 'ALL') return ledger;
    return ledger.filter((entry) => entry.referenceType === entryFilter);
  }, [ledger, entryFilter]);

  const refreshSelectedEnrollment = (enrollmentId: string) => {
    enrollmentService
      .getById(enrollmentId)
      .then((r) => {
        if (r.data?.data) setSelectedEnrollment(r.data.data);
      })
      .catch(() => {
        /* ignore background refresh failure */
      });
  };

  const applyConcessionMutation = useMutation({
    mutationFn: (data: { concessionType: 'PERCENTAGE' | 'FLAT'; concessionValue: number; reason?: string }) =>
      enrollmentService.applyConcession(selectedEnrollment!._id, data),
    onSuccess: (res) => {
      const amt = res.data?.data?.concessionAmount ?? 0;
      toast.success(`Concession of ${formatCurrency(amt)} applied`);
      setShowConcessionModal(false);
      setConcessionValue('');
      setConcessionReason('');
      qc.invalidateQueries({ queryKey: ['enrollment-ledger', selectedEnrollment?._id] });
      qc.invalidateQueries({ queryKey: ['student-enrollments', selectedStudent?._id] });
      if (selectedEnrollment?._id) refreshSelectedEnrollment(selectedEnrollment._id);
    },
    onError: (err: unknown) => toast.error(getApiErrorMessage(err, 'Failed to apply concession')),
  });

  const deletePaymentMutation = useMutation({
    mutationFn: (id: string) => paymentService.hardDelete(id),
    onSuccess: (res) => {
      toast.success(res.data?.message || 'Payment deleted successfully');
      setDeletingPaymentId(null);
      setDeletePhase(0);
      qc.invalidateQueries({ queryKey: ['enrollment-ledger', selectedEnrollment?._id] });
      qc.invalidateQueries({ queryKey: ['student-enrollments', selectedStudent?._id] });
      if (selectedEnrollment?._id) refreshSelectedEnrollment(selectedEnrollment._id);
    },
    onError: (err: unknown) => toast.error(getApiErrorMessage(err, 'Failed to delete payment')),
  });

  const handleSelectStudent = (s: Student) => {
    setSelectedStudent(s);
    setSearch('');
    setSelectedEnrollment(null);
    setEntryFilter('ALL');
  };

  const fetchAndShowReceipt = async (paymentId: string) => {
    if (!selectedEnrollment || !selectedStudent) return;
    setLoadingReceiptId(paymentId);
    try {
      const [receiptRes, paymentRes, freshEnrollmentRes] = await Promise.all([
        apiClient.get<ApiResponse<Receipt>>(`/receipts/by-payment/${paymentId}`),
        paymentService.getById(paymentId),
        enrollmentService.getById(selectedEnrollment._id),
      ]);

      const receipt = receiptRes.data.data;
      const payment = paymentRes.data.data;
      const freshEnrollment = freshEnrollmentRes.data.data ?? selectedEnrollment;

      if (!receipt || !payment) {
        throw new Error('Receipt payload missing');
      }

      const classId =
        typeof freshEnrollment.academicClassId === 'object'
          ? freshEnrollment.academicClassId._id
          : freshEnrollment.academicClassId;
      const classRes = await classesService.getClass(classId);
      const academicClass = classRes.data.data;

      if (!academicClass) {
        throw new Error('Class metadata missing');
      }

      setReceiptData({
        receipt,
        payment,
        enrollment: freshEnrollment,
        student: selectedStudent,
        academicClass,
      });
      setShowReceipt(true);
    } catch {
      toast.error('No receipt found for this transaction.');
    } finally {
      setLoadingReceiptId(null);
    }
  };

  const downloadPDF = async () => {
    if (!receiptRef.current || !receiptData) return;
    setDownloading(true);
    try {
      const canvas = await html2canvas(receiptRef.current, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
      });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const imgWidth = 210;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', 0, 0, imgWidth, imgHeight);
      pdf.save(`Receipt_${receiptData.receipt.receiptNumber}.pdf`);
    } catch {
      toast.error('Failed to generate PDF');
    } finally {
      setDownloading(false);
    }
  };

  useEffect(() => {
    setTopBar({
      title: 'Student Ledger',
      subtitle: selectedStudent
        ? `${selectedStudent.firstName} ${selectedStudent.lastName} · ${selectedStudent.admissionNumber}`
        : 'Inspect fee statements, installment credits, concessions, and official receipts',
      actions:
        selectedStudent && selectedEnrollment && selectedEnrollment.status === 'ONGOING' && balance > 0 ? (
          <M3Button
            variant="filled"
            size="sm"
            onClick={() =>
              navigate(`/payments?studentId=${selectedStudent._id}&enrollmentId=${selectedEnrollment._id}`)
            }
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Collect Payment</span>
          </M3Button>
        ) : undefined,
    });
  }, [setTopBar, selectedStudent, selectedEnrollment, balance, navigate]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  const concessionTotal = selectedEnrollment ? selectedEnrollment.totalFee - selectedEnrollment.netFee : 0;
  const totalPaid = selectedEnrollment ? Math.max(0, selectedEnrollment.netFee - balance) : 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Master Rail: Search, Selected Profile & Enrollments */}
        <div className="lg:col-span-4 space-y-4">
          {/* Student Search Card */}
          <M3Card variant="elevated" className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-on-surface flex items-center gap-2">
                <Search className="w-4 h-4 text-primary" />
                <span>Find Student</span>
              </h3>
              {selectedStudent && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStudent(null);
                    setSelectedEnrollment(null);
                    setSearch('');
                  }}
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name or admission ID..."
                className="w-full h-10 pl-10 pr-8 rounded-full bg-surface-container border border-outline-variant/60 text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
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

            {dSearch.length >= 2 && (
              <div className="rounded-2xl border border-outline-variant/60 overflow-hidden divide-y divide-outline-variant/45 max-h-72 overflow-y-auto">
                {searching ? (
                  <div className="p-3 space-y-2">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="h-10 rounded-lg bg-surface-container animate-pulse" />
                    ))}
                  </div>
                ) : students.length === 0 ? (
                  <div className="p-4 text-center text-xs text-on-surface-variant">
                    No students matched &ldquo;{dSearch}&rdquo;
                  </div>
                ) : (
                  students.map((s) => {
                    const isPicked = selectedStudent?._id === s._id;
                    return (
                      <button
                        key={s._id}
                        type="button"
                        onClick={() => handleSelectStudent(s)}
                        className={`w-full px-3.5 py-2.5 text-left flex items-center gap-3 transition-colors cursor-pointer ${
                          isPicked
                            ? 'bg-primary-container/45'
                            : 'bg-surface-container-lowest hover:bg-surface-container'
                        }`}
                      >
                        <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-xs shrink-0">
                          {s.firstName.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-on-surface truncate">
                            {s.firstName} {s.lastName}
                          </div>
                          <div className="text-[11px] font-mono text-on-surface-variant truncate">
                            {s.admissionNumber}
                          </div>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-on-surface-variant shrink-0" />
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </M3Card>

          {/* Selected Student Summary Card */}
          {selectedStudent && (
            <M3Card variant="tonal" className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-primary text-on-primary flex items-center justify-center font-bold text-base shrink-0">
                    {selectedStudent.firstName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-sm font-bold text-on-surface truncate">
                      {selectedStudent.firstName} {selectedStudent.lastName}
                    </h4>
                    <div className="text-xs font-mono text-on-surface-variant">
                      {selectedStudent.admissionNumber}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/students/${selectedStudent._id}/edit`)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-lowest/80 text-xs font-semibold text-primary hover:bg-surface-container-lowest transition-colors cursor-pointer shrink-0"
                >
                  <UserIcon className="w-3 h-3" />
                  <span>Profile</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-primary/15 text-xs">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-on-surface-variant font-semibold">
                    Phone
                  </div>
                  <div className="font-semibold text-on-surface mt-0.5 truncate">
                    {selectedStudent.phone}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-on-surface-variant font-semibold">
                    Parent / Guardian
                  </div>
                  <div className="font-semibold text-on-surface mt-0.5 truncate">
                    {selectedStudent.fatherName || '—'}
                  </div>
                </div>
              </div>
            </M3Card>
          )}

          {/* Student Enrollments List */}
          {selectedStudent && (
            <M3Card variant="elevated" className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                  Academic Enrollments
                </h3>
                <span className="text-xs font-semibold text-on-surface-variant">
                  {enrollments.length}
                </span>
              </div>

              {loadingEnrollments ? (
                <div className="space-y-2">
                  {Array.from({ length: 2 }).map((_, i) => (
                    <div key={i} className="h-16 rounded-xl bg-surface-container animate-pulse" />
                  ))}
                </div>
              ) : enrollments.length === 0 ? (
                <div className="p-4 text-center text-xs text-on-surface-variant rounded-xl bg-surface-container-low">
                  No enrollments found for this student.
                </div>
              ) : (
                <div className="space-y-2">
                  {enrollments.map((e) => {
                    const isPicked = selectedEnrollment?._id === e._id;
                    const due = e.outstandingBalance ?? 0;
                    const badge = ENROLLMENT_STATUS_BADGE[e.status];

                    return (
                      <button
                        key={e._id}
                        type="button"
                        onClick={() => {
                          setSelectedEnrollment(e);
                          setEntryFilter('ALL');
                        }}
                        className={`w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer space-y-2 ${
                          isPicked
                            ? 'bg-primary-container/35 border-primary ring-1 ring-primary/30'
                            : 'bg-surface-container-low/70 border-outline-variant/60 hover:bg-surface-container'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-on-surface">
                            {e.academicYear}
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-on-surface-variant truncate">
                          {formatCourseTitle(e.academicClassId, e._id)}
                        </div>
                        <div className="flex items-center justify-between pt-1 border-t border-outline-variant/40 text-xs">
                          <span className="text-on-surface-variant">Balance</span>
                          <span
                            className={`font-bold tabular-nums ${
                              due > 0 ? 'text-error' : 'text-tertiary'
                            }`}
                          >
                            {formatCurrency(due)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </M3Card>
          )}
        </div>

        {/* Right Detail Workspace: Ledger Metrics & Transactions */}
        <div className="lg:col-span-8 min-w-0">
          {!selectedEnrollment ? (
            <M3Card variant="elevated" className="p-8 min-h-[380px] flex items-center justify-center">
              <EmptyState
                type="payments"
                title="No enrollment selected"
                description="Search for a student on the left and select one of their enrollments to view fee totals, ledger entries, and receipts."
              />
            </M3Card>
          ) : (
            <M3Card variant="elevated" className="overflow-hidden">
              {/* Ledger Header */}
              <div className="p-5 border-b border-outline-variant/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-on-surface">Transaction Ledger</h3>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        ENROLLMENT_STATUS_BADGE[selectedEnrollment.status].cls
                      }`}
                    >
                      {ENROLLMENT_STATUS_BADGE[selectedEnrollment.status].label}
                    </span>
                  </div>
                  <p className="text-xs text-on-surface-variant mt-0.5 truncate">
                    {formatCourseTitle(selectedEnrollment.academicClassId, selectedEnrollment._id)} ·{' '}
                    {selectedEnrollment.academicYear}
                  </p>
                </div>

                {canConcession &&
                  selectedEnrollment.status === 'ONGOING' &&
                  selectedEnrollment.concessionType === 'NONE' && (
                    <M3Button
                      variant="tonal"
                      size="sm"
                      onClick={() => setShowConcessionModal(true)}
                      className="self-start sm:self-center shrink-0"
                    >
                      <Tag className="w-3.5 h-3.5" />
                      <span>Apply Concession</span>
                    </M3Button>
                  )}
              </div>

              {/* Program Expiry Account Settlement Notice (if applicable while unpaid) */}
              {selectedEnrollment.accountSettlement && balance > 0 && (
                <div className="mx-5 mt-4 p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/60 text-on-surface-variant text-xs flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-on-surface">
                      Program session closure assigned (
                      {format(new Date(selectedEnrollment.accountSettlement.settledAt), 'dd MMM yyyy')}):
                    </span>{' '}
                    &ldquo;{selectedEnrollment.accountSettlement.reason}&rdquo;. Fee balance of{' '}
                    <strong className="text-on-surface">{formatCurrency(balance)}</strong> remains unpaid on this ledger.
                  </div>
                </div>
              )}

              {/* 3-Card Student Enrollment Financial Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-5 bg-surface-container-low/50 border-b border-outline-variant/50">
                <div className="p-3.5 rounded-2xl bg-surface-container-lowest border border-outline-variant/55">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    Net Fee
                  </div>
                  <div className="text-lg font-bold text-on-surface tabular-nums mt-1">
                    {formatCurrency(selectedEnrollment.netFee)}
                  </div>
                  {concessionTotal > 0 && (
                    <div className="text-[11px] text-on-surface-variant mt-0.5">
                      After {formatCurrency(concessionTotal)} concession
                    </div>
                  )}
                </div>

                <div className="p-3.5 rounded-2xl bg-surface-container-lowest border border-outline-variant/55">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    Total Paid
                  </div>
                  <div className="text-lg font-bold text-tertiary tabular-nums mt-1">
                    {formatCurrency(totalPaid)}
                  </div>
                  <div className="text-[11px] text-on-surface-variant mt-0.5">
                    {selectedEnrollment.netFee > 0
                      ? `${Math.min(100, Math.round((totalPaid / selectedEnrollment.netFee) * 100))}% collected`
                      : 'Settled'}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-surface-container-lowest border border-outline-variant/55">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                    Outstanding
                  </div>
                  <div
                    className={`text-lg font-bold tabular-nums mt-1 ${
                      balance > 0 ? 'text-error' : 'text-tertiary'
                    }`}
                  >
                    {formatCurrency(balance)}
                  </div>
                  <div className="text-[11px] text-on-surface-variant mt-0.5">
                    {balance > 0 ? 'Balance due' : 'All dues cleared'}
                  </div>
                </div>
              </div>

              {/* Entry Type Filter Chips */}
              <div className="px-5 py-3 border-b border-outline-variant/45 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      { key: 'ALL', label: `All (${ledger.length})` },
                      {
                        key: 'PAYMENT',
                        label: `Payments (${ledger.filter((e) => e.referenceType === 'PAYMENT').length})`,
                      },
                      {
                        key: 'CONCESSION',
                        label: `Concessions (${ledger.filter((e) => e.referenceType === 'CONCESSION').length})`,
                      },
                      {
                        key: 'CANCELLATION',
                        label: `Reversals (${ledger.filter((e) => e.referenceType === 'CANCELLATION').length})`,
                      },
                    ] as const
                  ).map((chip) => (
                    <M3Chip
                      key={chip.key}
                      selected={entryFilter === chip.key}
                      onClick={() => setEntryFilter(chip.key)}
                    >
                      {chip.label}
                    </M3Chip>
                  ))}
                </div>
              </div>

              {/* Ledger Content */}
              {loadingLedger ? (
                <div className="p-5 space-y-3">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-12 rounded-xl bg-surface-container animate-pulse" />
                  ))}
                </div>
              ) : filteredLedger.length === 0 ? (
                <div className="p-8 text-center">
                  <ReceiptIcon className="w-9 h-9 text-on-surface-variant/40 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-on-surface">No transactions recorded</p>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {entryFilter === 'ALL'
                      ? 'Payments, concessions, and adjustments for this enrollment will appear here.'
                      : 'Try clearing the entry type filter to see all records.'}
                  </p>
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-outline-variant/60 bg-surface-container-low/80 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                          <th className="py-3 px-4">Date &amp; Time</th>
                          <th className="py-3 px-3">Description</th>
                          <th className="py-3 px-3">Type</th>
                          <th className="py-3 px-3">Recorded By</th>
                          <th className="py-3 px-3 text-right">Credit</th>
                          <th className="py-3 px-3 text-right">Debit</th>
                          <th className="no-print py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant/45 text-xs">
                        {filteredLedger.map((entry) => {
                          const badgeCls = REFERENCE_BADGE[entry.referenceType];
                          const isPayment = entry.referenceType === 'PAYMENT';
                          const isReceiptLoading = loadingReceiptId === entry.referenceId;

                          return (
                            <tr
                              key={entry._id}
                              className="hover:bg-surface-container-low/70 transition-colors"
                            >
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="font-semibold text-on-surface">
                                  {format(new Date(entry.createdAt), 'dd MMM yyyy')}
                                </div>
                                <div className="text-[11px] text-on-surface-variant">
                                  {format(new Date(entry.createdAt), 'hh:mm a')}
                                </div>
                              </td>
                              <td className="py-3 px-3 max-w-[200px] text-on-surface font-medium">
                                <TruncatedText
                                  text={entry.description}
                                  maxWidth="185px"
                                  modalTitle="Transaction Description"
                                />
                              </td>
                              <td className="py-3 px-3">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeCls}`}
                                >
                                  {entry.referenceType}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-on-surface-variant font-medium">
                                {getActorName(entry.createdBy)}
                              </td>
                              <td className="py-3 px-3 text-right font-bold text-tertiary tabular-nums whitespace-nowrap">
                                {entry.type === 'CREDIT' ? formatCurrency(entry.amount) : '—'}
                              </td>
                              <td className="py-3 px-3 text-right font-bold text-error tabular-nums whitespace-nowrap">
                                {entry.type === 'DEBIT' ? formatCurrency(entry.amount) : '—'}
                              </td>
                              <td className="no-print py-3 px-4 text-right">
                                {isPayment ? (
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => fetchAndShowReceipt(entry.referenceId)}
                                      disabled={isReceiptLoading}
                                      title="View / Download Receipt"
                                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-semibold hover:brightness-95 transition-all cursor-pointer disabled:opacity-50"
                                    >
                                      <Download className="w-3 h-3" />
                                      <span>{isReceiptLoading ? '...' : 'Receipt'}</span>
                                    </button>
                                    {canDeletePayment && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDeletingPaymentId(entry.referenceId);
                                          setDeletePhase(1);
                                        }}
                                        title="Delete Payment Entry"
                                        aria-label="Delete Payment Entry"
                                        className="inline-flex items-center justify-center w-7 h-7 rounded-full border border-error/30 text-error hover:bg-error-container/60 transition-colors cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-on-surface-variant">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Ledger Cards */}
                  <div className="md:hidden divide-y divide-outline-variant/50">
                    {filteredLedger.map((entry) => {
                      const badgeCls = REFERENCE_BADGE[entry.referenceType];
                      const isPayment = entry.referenceType === 'PAYMENT';
                      const isCredit = entry.type === 'CREDIT';
                      const isReceiptLoading = loadingReceiptId === entry.referenceId;

                      return (
                        <div key={entry._id} className="p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeCls}`}
                                >
                                  {entry.referenceType}
                                </span>
                                <span className="text-[11px] text-on-surface-variant">
                                  {format(new Date(entry.createdAt), 'dd MMM yyyy · hh:mm a')}
                                </span>
                              </div>
                              <p className="text-xs font-semibold text-on-surface break-words pt-0.5">
                                {entry.description}
                              </p>
                            </div>
                            <div
                              className={`text-sm font-bold tabular-nums shrink-0 ${
                                isCredit ? 'text-tertiary' : 'text-error'
                              }`}
                            >
                              {isCredit ? '+' : '-'}
                              {formatCurrency(entry.amount)}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-on-surface-variant">
                            <span>By {getActorName(entry.createdBy)}</span>
                            {isPayment && (
                              <div className="flex items-center gap-1.5">
                                <M3Button
                                  variant="tonal"
                                  size="sm"
                                  disabled={isReceiptLoading}
                                  onClick={() => fetchAndShowReceipt(entry.referenceId)}
                                >
                                  <Download className="w-3 h-3" />
                                  <span>{isReceiptLoading ? 'Loading...' : 'Receipt'}</span>
                                </M3Button>
                                {canDeletePayment && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDeletingPaymentId(entry.referenceId);
                                      setDeletePhase(1);
                                    }}
                                    className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-error/30 text-error hover:bg-error-container/60 cursor-pointer"
                                    aria-label="Delete Payment"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </M3Card>
          )}
        </div>
      </div>

      {/* Official Receipt Preview Modal */}
      <Modal
        isOpen={showReceipt}
        onClose={() => setShowReceipt(false)}
        title="Official Receipt Preview"
        maxWidth="1024px"
      >
        {receiptData && (
          <div className="space-y-4">
            <div className="no-print flex items-center justify-end gap-2">
              <M3Button variant="outlined" size="sm" onClick={downloadPDF} disabled={downloading}>
                <Download className="w-4 h-4" />
                <span>{downloading ? 'Generating...' : 'Download PDF'}</span>
              </M3Button>
              <M3Button variant="filled" size="sm" onClick={() => handlePrint()}>
                <Printer className="w-4 h-4" />
                <span>Print Receipt</span>
              </M3Button>
            </div>
            <div ref={receiptRef} className="overflow-auto">
              <ProfessionalReceipt {...receiptData} />
            </div>
          </div>
        )}
      </Modal>

      {/* Apply Concession Bottom Sheet */}
      <M3BottomSheet
        open={showConcessionModal && Boolean(selectedEnrollment)}
        onClose={() => setShowConcessionModal(false)}
        title="Apply Concession"
        subtitle="Add a fee concession to this student enrollment"
      >
        {selectedEnrollment && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const val = parseFloat(concessionValue);
              if (!val || val <= 0) {
                toast.error('Please enter a valid concession value');
                return;
              }
              applyConcessionMutation.mutate({
                concessionType,
                concessionValue: val,
                reason: concessionReason.trim() || 'Not specified',
              });
            }}
            className="space-y-4"
          >
            <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/50 flex items-center justify-between text-xs">
              <div>
                <div className="text-on-surface-variant">Academic Year</div>
                <div className="font-bold text-on-surface mt-0.5">{selectedEnrollment.academicYear}</div>
              </div>
              <div className="text-right">
                <div className="text-on-surface-variant">Current Net Fee</div>
                <div className="font-bold text-primary text-sm tabular-nums mt-0.5">
                  {formatCurrency(selectedEnrollment.netFee)}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Concession Type *
              </label>
              <select
                value={concessionType}
                onChange={(e) => setConcessionType(e.target.value as 'PERCENTAGE' | 'FLAT')}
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
                inputMode="decimal"
                value={concessionValue}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^0-9.]/g, '');
                  const parts = raw.split('.');
                  const cleaned = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : raw;
                  setConcessionValue(cleaned);
                }}
                placeholder="e.g. 10 for 10% or 5000 for ₹5000"
                required
                className="w-full h-10 px-3.5 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Reason (optional)
              </label>
              <textarea
                rows={3}
                value={concessionReason}
                onChange={(e) => setConcessionReason(e.target.value)}
                placeholder="Optional reason for concession..."
                className="w-full p-3 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <M3Button variant="text" type="button" onClick={() => setShowConcessionModal(false)}>
                Cancel
              </M3Button>
              <M3Button variant="filled" type="submit" disabled={applyConcessionMutation.isPending}>
                {applyConcessionMutation.isPending ? 'Applying...' : 'Apply Concession'}
              </M3Button>
            </div>
          </form>
        )}
      </M3BottomSheet>

      {/* Double-Confirmation Hard Delete Payment Sheet */}
      <M3BottomSheet
        open={deletePhase > 0 && Boolean(deletingPaymentId)}
        onClose={() => {
          setDeletePhase(0);
          setDeletingPaymentId(null);
        }}
        title={deletePhase === 1 ? 'Delete Payment Entry?' : 'Final Warning'}
        subtitle="Permanent ledger removal"
      >
        {deletingPaymentId && (
          <div className="space-y-4 text-center">
            <div className="w-14 h-14 rounded-full bg-error-container text-on-error-container flex items-center justify-center mx-auto">
              <AlertTriangle className="w-7 h-7" />
            </div>

            {deletePhase === 1 ? (
              <>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  You are about to delete this payment record. This will{' '}
                  <strong className="text-on-surface">recalculate the student&apos;s balance</strong> and
                  remove its associated financial trace.
                </p>
                <div className="flex items-center gap-2 pt-2">
                  <M3Button
                    variant="outlined"
                    fullWidth
                    onClick={() => {
                      setDeletePhase(0);
                      setDeletingPaymentId(null);
                    }}
                  >
                    Cancel
                  </M3Button>
                  <M3Button variant="danger" fullWidth onClick={() => setDeletePhase(2)}>
                    Continue
                  </M3Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  This action is <strong className="text-error">irreversible</strong>. The receipt and
                  ledger entries will be permanently purged from the system.
                </p>
                <div className="flex items-center gap-2 pt-2">
                  <M3Button
                    variant="outlined"
                    fullWidth
                    onClick={() => {
                      setDeletePhase(0);
                      setDeletingPaymentId(null);
                    }}
                  >
                    No, Keep It
                  </M3Button>
                  <M3Button
                    variant="danger"
                    fullWidth
                    disabled={deletePaymentMutation.isPending}
                    onClick={() => deletePaymentMutation.mutate(deletingPaymentId)}
                  >
                    {deletePaymentMutation.isPending ? 'Deleting...' : 'Yes, Delete Forever'}
                  </M3Button>
                </div>
              </>
            )}
          </div>
        )}
      </M3BottomSheet>
    </div>
  );
}
