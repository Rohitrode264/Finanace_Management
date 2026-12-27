import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { useReactToPrint } from 'react-to-print';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Printer,
  Search,
  Smartphone,
  Tag,
  UserCheck,
  X,
} from 'lucide-react';
import { M3Button, M3Card, M3Chip } from '../../components/m3/M3Components';
import { Modal } from '../../components/ui/Modal';
import { ProfessionalReceipt } from '../../components/receipts/ProfessionalReceipt';
import { useTopBarStore } from '../../store/topBarStore';
import { useAuthStore } from '../../store/authStore';
import { useDebounce } from '../../hooks/useDebounce';
import { studentsService } from '../../api/services/students.service';
import { enrollmentService } from '../../api/services/enrollment.service';
import { paymentService } from '../../api/services/payment.service';
import { classesService } from '../../api/services/classes.service';
import apiClient from '../../api/client';
import { formatCurrency } from '../../utils/currency';
import type {
  AcademicClass,
  ApiResponse,
  ClassTemplate,
  Enrollment,
  InstallmentPlan,
  Payment,
  PaymentMode,
  ProcessPaymentResult,
  Receipt,
  Student,
} from '../../types';

type EnrollmentWithBalance = Enrollment & { outstandingBalance?: number };

interface ReceiptPreviewData {
  receipt: Receipt;
  payment: Payment;
  enrollment: Enrollment;
  student: Student;
  academicClass: AcademicClass;
}

interface ComputedInstallment extends InstallmentPlan {
  paidTotal: number;
  remaining: number;
  status: 'PAID' | 'PARTIAL' | 'DUE';
}

const PAYMENT_MODES: { value: PaymentMode; label: string; icon: React.ElementType; hint: string }[] = [
  { value: 'CASH', label: 'Cash', icon: Banknote, hint: 'Handwritten / cash counter note (optional)' },
  { value: 'UPI', label: 'UPI', icon: Smartphone, hint: 'UPI Ref / UTR number' },
  { value: 'CARD', label: 'Card', icon: CreditCard, hint: 'POS auth code / last 4 digits' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer', icon: Building2, hint: 'NEFT / IMPS / RTGS reference' },
  { value: 'CHEQUE', label: 'Cheque', icon: FileText, hint: 'Enter cheque details below' },
];

function resolveClass(classRef: AcademicClass | string | null | undefined): AcademicClass | null {
  if (!classRef || typeof classRef === 'string') return null;
  return classRef;
}

function formatProgramTitle(
  classRef: AcademicClass | string | null | undefined,
  enrollmentId: string,
  studentProgram?: string
): string {
  const cls = resolveClass(classRef);
  const prefix = studentProgram ? `${studentProgram} · ` : '';
  if (!cls) return `${prefix}Enrollment #${enrollmentId.slice(-6)}`;
  const tpl = typeof cls.templateId === 'object' ? (cls.templateId as ClassTemplate) : null;
  if (tpl) {
    return `${prefix}Class ${tpl.grade}${tpl.stream ? ` · ${tpl.stream}` : ''}${tpl.board ? ` (${tpl.board})` : ''} — Sec ${cls.section}`;
  }
  return `${prefix}Sec ${cls.section}`;
}

function formatCompactClass(classRef: AcademicClass | string | null | undefined, enrollmentId: string): string {
  const cls = resolveClass(classRef);
  if (!cls) return `#${enrollmentId.slice(-6)}`;
  const tpl = typeof cls.templateId === 'object' ? (cls.templateId as ClassTemplate) : null;
  if (tpl) {
    return `Class ${tpl.grade}${tpl.stream ? ` · ${tpl.stream}` : ''} · ${cls.section}`;
  }
  return `Sec ${cls.section}`;
}

function safeFormatDate(dateValue?: string | null): string {
  if (!dateValue) return '—';
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return '—';
  return format(parsed, 'dd MMM yyyy');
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

function computeInstallmentSchedule(enrollment: EnrollmentWithBalance): ComputedInstallment[] {
  const cls = resolveClass(enrollment.academicClassId);
  const sortedPlan = [...(cls?.installmentPlan ?? [])].sort(
    (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
  );

  let tempPaid = enrollment.netFee - (enrollment.outstandingBalance ?? 0);
  let tempConcession = enrollment.totalFee - enrollment.netFee;

  return sortedPlan.map((ins) => {
    const concessionCover = Math.min(ins.amount, Math.max(0, tempConcession));
    tempConcession -= concessionCover;

    const cashPaid = Math.min(ins.amount - concessionCover, Math.max(0, tempPaid));
    tempPaid -= cashPaid;

    const paidTotal = concessionCover + cashPaid;
    const remaining = Math.max(0, ins.amount - paidTotal);
    const status: 'PAID' | 'PARTIAL' | 'DUE' =
      remaining < 0.01 ? 'PAID' : paidTotal > 0.01 ? 'PARTIAL' : 'DUE';

    return { ...ins, paidTotal, remaining, status };
  });
}

export function PaymentEntryPage() {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const [studentSearch, setStudentSearch] = useState('');
  const dSearch = useDebounce(studentSearch, 250);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [enrollment, setEnrollment] = useState<EnrollmentWithBalance | null>(null);
  const [step, setStep] = useState<'search' | 'enrollment' | 'pay' | 'success'>('search');

  const [amount, setAmount] = useState('');
  const [selectedInsts, setSelectedInsts] = useState<number[]>([]);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('CASH');
  const [transactionRef, setTransactionRef] = useState('');
  const [bankName, setBankName] = useState('');
  const [chequeNumber, setChequeNumber] = useState('');
  const [chequeDate, setChequeDate] = useState('');

  const [result, setResult] = useState<ProcessPaymentResult | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [loadingReceipt, setLoadingReceipt] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [receiptData, setReceiptData] = useState<ReceiptPreviewData | null>(null);
  const receiptRef = useRef<HTMLDivElement>(null);
  const deepLinkAppliedRef = useRef(false);

  const handlePrint = useReactToPrint({
    contentRef: receiptRef,
    documentTitle: receiptData?.receipt?.receiptNumber
      ? `Receipt_${receiptData.receipt.receiptNumber}`
      : 'Receipt_NCP',
    pageStyle: `@page { size: A5 portrait; margin: 10mm; }`,
  });

  const { data: studentsRes, isFetching: sLoading } = useQuery({
    queryKey: ['payment-student-search', dSearch],
    queryFn: () => studentsService.list({ search: dSearch, limit: 8 }),
    enabled: dSearch.length >= 2 && step === 'search',
  });

  const { data: studentEnrollmentsRes, isFetching: eLoading } = useQuery({
    queryKey: ['enrollments-for-student', selectedStudent?._id],
    queryFn: () => enrollmentService.getByStudentId(selectedStudent!._id),
    enabled: Boolean(selectedStudent) && (step === 'enrollment' || step === 'pay'),
  });

  const students: Student[] = studentsRes?.data?.data?.students ?? [];
  const studentEnrollments: EnrollmentWithBalance[] = useMemo(
    () => studentEnrollmentsRes?.data?.data ?? [],
    [studentEnrollmentsRes?.data?.data]
  );

  // Apply ?enrollmentId=... deep link once when present; otherwise let the user select the course explicitly
  useEffect(() => {
    if (deepLinkAppliedRef.current || step !== 'enrollment' || eLoading || studentEnrollments.length === 0) return;
    const urlEnrollmentId = searchParams.get('enrollmentId');
    if (!urlEnrollmentId) return;

    const target = studentEnrollments.find((en) => en._id === urlEnrollmentId);
    if (target) {
      deepLinkAppliedRef.current = true;
      const raf = requestAnimationFrame(() => {
        setEnrollment(target);
        setStep('pay');
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [step, eLoading, studentEnrollments, searchParams]);

  // Optional deep link via ?studentId=...
  useEffect(() => {
    const paramStudentId = searchParams.get('studentId');
    if (!paramStudentId || selectedStudent) return;
    let active = true;
    studentsService
      .getById(paramStudentId)
      .then((res) => {
        if (active && res.data?.data) {
          setSelectedStudent(res.data.data);
          setStep('enrollment');
        }
      })
      .catch(() => {
        /* ignore invalid query param */
      });
    return () => {
      active = false;
    };
  }, [searchParams, selectedStudent]);

  const resetFlow = useCallback(() => {
    setStudentSearch('');
    setSelectedStudent(null);
    setEnrollment(null);
    setAmount('');
    setSelectedInsts([]);
    setPaymentMode('CASH');
    setTransactionRef('');
    setBankName('');
    setChequeNumber('');
    setChequeDate('');
    setResult(null);
    setReceiptData(null);
    setStep('search');
  }, []);

  const handleSelectStudent = (s: Student) => {
    setSelectedStudent(s);
    setEnrollment(null);
    setAmount('');
    setSelectedInsts([]);
    setStep('enrollment');
  };

  const handleSelectEnrollment = (en: EnrollmentWithBalance) => {
    setEnrollment(en);
    setAmount('');
    setSelectedInsts([]);
    setStep('pay');
  };

  const schedule = useMemo(
    () => (enrollment ? computeInstallmentSchedule(enrollment) : []),
    [enrollment]
  );

  const dueInstallments = useMemo(
    () => schedule.filter((ins) => ins.remaining > 0.01),
    [schedule]
  );

  const numericAmount = parseFloat(amount) || 0;
  const outstandingBalance = enrollment?.outstandingBalance ?? 0;

  const toggleInstallment = (ins: ComputedInstallment) => {
    const nextSelected = selectedInsts.includes(ins.installmentNo)
      ? selectedInsts.filter((n) => n !== ins.installmentNo)
      : [...selectedInsts, ins.installmentNo];

    const sum = schedule
      .filter((item) => nextSelected.includes(item.installmentNo))
      .reduce((acc, item) => acc + item.remaining, 0);

    setSelectedInsts(nextSelected);
    setAmount(sum > 0 ? String(Number(sum.toFixed(2))) : '');
  };

  const selectFullBalance = () => {
    if (outstandingBalance <= 0) return;
    setSelectedInsts(dueInstallments.map((d) => d.installmentNo));
    setAmount(String(Number(outstandingBalance.toFixed(2))));
  };

  const createPaymentMutation = useMutation({
    mutationFn: () =>
      paymentService.create({
        enrollmentId: enrollment!._id,
        amount: numericAmount,
        paymentMode,
        transactionRef: transactionRef.trim() || undefined,
        bankName: paymentMode === 'CHEQUE' ? bankName.trim() : undefined,
        chequeNumber: paymentMode === 'CHEQUE' ? chequeNumber.trim() : undefined,
        chequeDate: paymentMode === 'CHEQUE' ? chequeDate : undefined,
        fingerprintVerified: false,
      }),
    onSuccess: (res) => {
      const data = res.data?.data;
      if (data) setResult(data);
      setStep('success');
      qc.invalidateQueries({ queryKey: ['all-enrollments'] });
      qc.invalidateQueries({ queryKey: ['enrollments-for-student'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(`Payment recorded! Receipt: ${data?.receiptNumber ?? ''}`);
    },
    onError: (err: unknown) =>
      toast.error(getApiErrorMessage(err, 'Payment failed. Please try again.')),
  });

  const fetchAndShowReceipt = async (paymentId: string) => {
    if (!selectedStudent || !enrollment) return;
    setLoadingReceipt(true);
    try {
      const [receiptRes, paymentRes, freshEnrollmentRes] = await Promise.all([
        apiClient.get<ApiResponse<Receipt>>(`/receipts/by-payment/${paymentId}`),
        paymentService.getById(paymentId),
        enrollmentService.getById(enrollment._id),
      ]);

      const receipt = receiptRes.data.data;
      const payment = paymentRes.data.data;
      const freshEnrollment = freshEnrollmentRes.data.data;

      if (!receipt || !payment || !freshEnrollment) {
        throw new Error('Incomplete receipt payload');
      }

      const classId =
        typeof freshEnrollment.academicClassId === 'object'
          ? freshEnrollment.academicClassId._id
          : freshEnrollment.academicClassId;
      const classRes = await classesService.getClass(classId);
      const academicClass = classRes.data.data;

      if (!academicClass) {
        throw new Error('Class data unavailable');
      }

      setReceiptData({
        receipt,
        payment,
        enrollment: freshEnrollment,
        student: selectedStudent,
        academicClass,
      });
      setShowReceiptModal(true);
    } catch {
      toast.error('Failed to load receipt preview.');
    } finally {
      setLoadingReceipt(false);
    }
  };

  const downloadPDF = async () => {
    if (!receiptRef.current || !receiptData) return;
    setDownloadingPdf(true);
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
      setDownloadingPdf(false);
    }
  };

  useEffect(() => {
    setTopBar({
      title: 'Collect Payment',
      subtitle: selectedStudent
        ? `${selectedStudent.firstName} ${selectedStudent.lastName} · ${selectedStudent.admissionNumber}`
        : 'Search a student to record a fee payment and issue an official receipt',
      actions: selectedStudent ? (
        <M3Button variant="outlined" size="sm" onClick={resetFlow}>
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>New Search</span>
        </M3Button>
      ) : undefined,
    });
  }, [setTopBar, selectedStudent, resetFlow]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  const stepperSteps: {
    id: 'search' | 'enrollment' | 'pay' | 'success';
    label: string;
    detail: string;
  }[] = [
    {
      id: 'search',
      label: 'Student',
      detail: selectedStudent ? `${selectedStudent.firstName} ${selectedStudent.lastName}` : 'Search profile',
    },
    {
      id: 'enrollment',
      label: 'Course',
      detail: enrollment ? formatCompactClass(enrollment.academicClassId, enrollment._id) : 'Select class',
    },
    {
      id: 'pay',
      label: 'Payment',
      detail: result
        ? formatCurrency(result.payment.amount)
        : numericAmount > 0
        ? formatCurrency(numericAmount)
        : 'Amount & mode',
    },
    {
      id: 'success',
      label: 'Receipt',
      detail: result?.receiptNumber ?? 'Confirmation',
    },
  ];
  const currentStepIdx = stepperSteps.findIndex((s) => s.id === step);

  const selectedModeMeta = PAYMENT_MODES.find((m) => m.value === paymentMode) ?? PAYMENT_MODES[0];
  const balanceAfterPayment = Math.max(0, outstandingBalance - numericAmount);
  const canSubmit =
    numericAmount > 0 &&
    numericAmount <= outstandingBalance + 0.01 &&
    !createPaymentMutation.isPending &&
    (paymentMode !== 'CHEQUE' || (bankName.trim() && chequeNumber.trim() && chequeDate));

  return (
    <div className="space-y-4">
      {/* Google Material 3 Step Progression Band */}
      <div className="w-full">
        {/* Desktop / Tablet Segmented Pill Band */}
        <div
          role="navigation"
          aria-label="Payment collection progress"
          className="hidden sm:grid grid-cols-4 gap-1.5 p-1.5 rounded-2xl bg-surface-container border border-outline-variant/45"
        >
          {stepperSteps.map((s, idx) => {
            const isDone = idx < currentStepIdx;
            const isActive = idx === currentStepIdx;
            const clickable = isDone && step !== 'success';
            return (
              <button
                key={s.id}
                type="button"
                disabled={!clickable}
                onClick={() => clickable && setStep(s.id)}
                className={`relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left transition-all duration-200 ease-[cubic-bezier(0.2,0,0,1)] ${
                  isActive
                    ? 'bg-surface-container-lowest shadow-xs ring-1 ring-outline-variant/60'
                    : clickable
                    ? 'hover:bg-surface-container-lowest/65 cursor-pointer'
                    : 'cursor-default'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-full text-xs font-bold inline-flex items-center justify-center shrink-0 transition-colors ${
                    isActive
                      ? 'bg-primary text-on-primary shadow-2xs'
                      : isDone
                      ? 'bg-primary-container text-on-primary-container'
                      : 'bg-surface-container-high text-on-surface-variant/80'
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5" strokeWidth={2.5} /> : idx + 1}
                </span>

                <div className="min-w-0 flex-1">
                  <div
                    className={`text-xs font-semibold leading-tight truncate ${
                      isActive
                        ? 'text-primary'
                        : isDone
                        ? 'text-on-surface'
                        : 'text-on-surface-variant/80'
                    }`}
                  >
                    {s.label}
                  </div>
                  <div className="text-[11px] text-on-surface-variant truncate mt-0.5 leading-tight">
                    {s.detail}
                  </div>
                </div>

                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-4 bottom-0 h-[2.5px] rounded-full bg-primary"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Mobile Expressive Segmented Progress Header */}
        <div className="sm:hidden rounded-2xl bg-surface-container-lowest border border-outline-variant/55 p-3.5 space-y-2.5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-primary-container text-on-primary-container text-[11px] font-bold shrink-0">
                Step {currentStepIdx + 1} of {stepperSteps.length}
              </span>
              <span className="text-sm font-bold text-on-surface truncate">
                {stepperSteps[currentStepIdx]?.label}
              </span>
            </div>

            {currentStepIdx > 0 && step !== 'success' && (
              <button
                type="button"
                onClick={() => setStep(stepperSteps[currentStepIdx - 1].id)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>{stepperSteps[currentStepIdx - 1].label}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {stepperSteps.map((s, idx) => {
              const isDone = idx < currentStepIdx;
              const isActive = idx === currentStepIdx;
              const clickable = isDone && step !== 'success';
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && setStep(s.id)}
                  aria-label={`Step ${idx + 1}: ${s.label}`}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    isActive
                      ? 'bg-primary'
                      : isDone
                      ? 'bg-primary/45 cursor-pointer'
                      : 'bg-surface-container-high cursor-default'
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* STEP 1: Fast Student Search */}
      {step === 'search' && (
        <div className="max-w-2xl mx-auto">
          <M3Card variant="elevated" className="p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-on-surface">Find Student</h2>
              <p className="text-xs text-on-surface-variant">
                Search by student name, admission number, or phone to start collecting payment.
              </p>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                autoFocus
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setStudentSearch('');
                  if (e.key === 'Enter' && students.length === 1) {
                    handleSelectStudent(students[0]);
                  }
                }}
                placeholder="Type student name, admission no., or phone..."
                className="w-full h-12 pl-11 pr-10 rounded-full bg-surface-container border border-outline-variant/70 text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
              />
              {studentSearch && (
                <button
                  type="button"
                  onClick={() => setStudentSearch('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-on-surface-variant hover:bg-surface-container-high cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {dSearch.length >= 2 ? (
              <div className="rounded-2xl border border-outline-variant/70 bg-surface-container-low/40 overflow-hidden divide-y divide-outline-variant/50">
                {sLoading ? (
                  <div className="p-4 space-y-2.5">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="h-12 rounded-xl bg-surface-container animate-pulse" />
                    ))}
                  </div>
                ) : students.length === 0 ? (
                  <div className="p-6 text-center text-sm text-on-surface-variant">
                    No students matched <strong className="text-on-surface">&ldquo;{dSearch}&rdquo;</strong>
                  </div>
                ) : (
                  students.map((s) => {
                    const isActive = s.status === 'ACTIVE';
                    const initials = `${s.firstName.charAt(0)}${s.lastName?.charAt(0) ?? ''}`.toUpperCase();
                    return (
                      <button
                        key={s._id}
                        type="button"
                        onClick={() => handleSelectStudent(s)}
                        className="w-full px-4 py-3.5 text-left flex items-center gap-3.5 bg-surface-container-lowest hover:bg-surface-container transition-colors cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-sm shrink-0">
                          {initials}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-on-surface truncate">
                              {s.firstName} {s.lastName}
                            </span>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                isActive
                                  ? 'bg-tertiary-container text-on-tertiary-container'
                                  : 'bg-error-container text-on-error-container'
                              }`}
                            >
                              {s.status}
                            </span>
                          </div>
                          <div className="text-xs text-on-surface-variant mt-0.5 truncate">
                            <span className="font-mono text-on-surface font-medium">
                              {s.admissionNumber}
                            </span>{' '}
                            · {s.phone}
                            {s.fatherName ? ` · C/O ${s.fatherName}` : ''}
                            {s.currentEnrollment?.className
                              ? ` · ${s.currentEnrollment.className}${
                                  s.currentEnrollment.section ? ` (${s.currentEnrollment.section})` : ''
                                }`
                              : ''}
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-on-surface-variant shrink-0" />
                      </button>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="py-4 text-center text-xs text-on-surface-variant">
                Enter at least 2 characters to search active student profiles.
              </div>
            )}
          </M3Card>
        </div>
      )}

      {/* STEP 2: Enrollment / Course Selection */}
      {step === 'enrollment' && selectedStudent && (
        <div className="max-w-2xl mx-auto space-y-4">
          <M3Card variant="tonal" className="p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center font-bold text-sm shrink-0">
                {selectedStudent.firstName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-on-surface truncate">
                  {selectedStudent.firstName} {selectedStudent.lastName}
                </div>
                <div className="text-xs text-on-surface-variant font-mono">
                  {selectedStudent.admissionNumber} · {selectedStudent.phone}
                </div>
              </div>
            </div>
            <M3Button variant="text" size="sm" onClick={() => setStep('search')}>
              Change
            </M3Button>
          </M3Card>

          <M3Card variant="elevated" className="p-5 space-y-4">
            <h3 className="text-base font-bold text-on-surface">Select Course / Enrollment</h3>

            {eLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 2 }).map((_, i) => (
                  <div key={i} className="h-20 rounded-2xl bg-surface-container animate-pulse" />
                ))}
              </div>
            ) : studentEnrollments.length === 0 ? (
              <div className="p-6 text-center rounded-2xl bg-surface-container-low text-sm text-on-surface-variant">
                This student has no active enrollments. Enroll them into a class first.
              </div>
            ) : (
              <div className="space-y-2.5">
                {studentEnrollments.map((en) => {
                  const due = en.outstandingBalance ?? 0;
                  const isOngoing = en.status === 'ONGOING';
                  return (
                    <button
                      key={en._id}
                      type="button"
                      onClick={() => handleSelectEnrollment(en)}
                      className="w-full p-4 rounded-2xl border border-outline-variant/80 bg-surface-container-lowest hover:border-primary hover:bg-surface-container-low/60 transition-all text-left flex items-center justify-between gap-4 cursor-pointer"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-bold text-on-surface truncate">
                          {formatProgramTitle(en.academicClassId, en._id, selectedStudent.program)}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                          <span>Year: {en.academicYear}</span>
                          <span>·</span>
                          <span
                            className={`font-semibold ${
                              isOngoing ? 'text-tertiary' : 'text-on-surface-variant'
                            }`}
                          >
                            {en.status}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[11px] font-medium text-on-surface-variant">Balance Due</div>
                        <div
                          className={`text-base font-bold tabular-nums ${
                            due > 0 ? 'text-error' : 'text-tertiary'
                          }`}
                        >
                          {formatCurrency(due)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </M3Card>
        </div>
      )}

      {/* STEP 3: Optimal 2-Column M3 Payment Workspace */}
      {step === 'pay' && selectedStudent && enrollment && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Column (7/12): Student Summary + Interactive Installment Schedule */}
          <div className="lg:col-span-7 space-y-4">
            {/* Compact Student & Balance Card */}
            <M3Card variant="elevated" className="p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-outline-variant/50">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center font-bold text-sm shrink-0">
                    {selectedStudent.firstName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-on-surface truncate">
                        {selectedStudent.firstName} {selectedStudent.lastName}
                      </h3>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          enrollment.status === 'ONGOING'
                            ? 'bg-tertiary-container text-on-tertiary-container'
                            : 'bg-error-container text-on-error-container'
                        }`}
                      >
                        {enrollment.status}
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-variant truncate">
                      {formatProgramTitle(enrollment.academicClassId, enrollment._id, selectedStudent.program)}
                    </p>
                  </div>
                </div>

                <M3Button
                  variant="tonal"
                  size="sm"
                  onClick={() => setStep('enrollment')}
                  className="self-start sm:self-center shrink-0"
                >
                  Change Course
                </M3Button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-surface-container-low">
                  <div className="text-[11px] font-medium text-on-surface-variant">Net Fee</div>
                  <div className="text-base font-bold text-on-surface tabular-nums mt-0.5">
                    {formatCurrency(enrollment.netFee)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface-container-low">
                  <div className="text-[11px] font-medium text-on-surface-variant">Paid So Far</div>
                  <div className="text-base font-bold text-tertiary tabular-nums mt-0.5">
                    {formatCurrency(enrollment.netFee - outstandingBalance)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface-container-low">
                  <div className="text-[11px] font-medium text-on-surface-variant">Outstanding</div>
                  <div
                    className={`text-base font-bold tabular-nums mt-0.5 ${
                      outstandingBalance > 0 ? 'text-error' : 'text-tertiary'
                    }`}
                  >
                    {formatCurrency(outstandingBalance)}
                  </div>
                </div>
              </div>

              {enrollment.concessionType !== 'NONE' && (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-secondary-container text-on-secondary-container text-xs font-medium">
                  <Tag className="w-3.5 h-3.5" />
                  <span>
                    Concession applied:{' '}
                    {enrollment.concessionType === 'PERCENTAGE'
                      ? `${enrollment.concessionValue}%`
                      : formatCurrency(enrollment.concessionValue)}
                  </span>
                </div>
              )}
            </M3Card>

            {/* Installment Plan Breakdown */}
            {enrollment.status === 'ONGOING' && (
              <M3Card variant="elevated" className="overflow-hidden">
                <div className="px-5 py-3.5 border-b border-outline-variant/50 flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-on-surface">Installment Schedule</h4>
                    <p className="text-[11px] text-on-surface-variant">
                      Tap any due row to add or remove its remaining balance
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-on-surface-variant">
                    {schedule.filter((s) => s.status === 'PAID').length}/{schedule.length} Paid
                  </span>
                </div>

                {schedule.length === 0 ? (
                  <div className="p-6 text-center text-xs text-on-surface-variant">
                    No installment schedule attached to this class.
                  </div>
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden sm:block overflow-x-auto">
                      <table className="w-full border-collapse text-left">
                        <thead>
                          <tr className="bg-surface-container-low/80 border-b border-outline-variant/50 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                            <th className="py-2.5 px-4">#</th>
                            <th className="py-2.5 px-3">Due Date</th>
                            <th className="py-2.5 px-3 text-right">Amount</th>
                            <th className="py-2.5 px-3 text-right">Paid</th>
                            <th className="py-2.5 px-3 text-right">Remaining</th>
                            <th className="py-2.5 px-4 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant/45 text-xs">
                          {schedule.map((ins) => {
                            const canPick = ins.remaining > 0.01;
                            const isSelected = selectedInsts.includes(ins.installmentNo);
                            return (
                              <tr
                                key={ins.installmentNo}
                                onClick={() => canPick && toggleInstallment(ins)}
                                className={`transition-colors ${
                                  canPick ? 'cursor-pointer' : ''
                                } ${
                                  isSelected
                                    ? 'bg-primary-container/40'
                                    : canPick
                                    ? 'hover:bg-surface-container-low/70'
                                    : ''
                                }`}
                              >
                                <td className="py-2.5 px-4 font-semibold text-on-surface">
                                  Inst {ins.installmentNo}
                                </td>
                                <td className="py-2.5 px-3 text-on-surface-variant whitespace-nowrap">
                                  {safeFormatDate(ins.dueDate)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-medium text-on-surface tabular-nums whitespace-nowrap">
                                  {formatCurrency(ins.amount)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-semibold text-tertiary tabular-nums whitespace-nowrap">
                                  {formatCurrency(ins.paidTotal)}
                                </td>
                                <td
                                  className={`py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                                    canPick ? 'text-error' : 'text-on-surface-variant'
                                  }`}
                                >
                                  {formatCurrency(ins.remaining)}
                                </td>
                                <td className="py-2.5 px-4 text-center">
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                      ins.status === 'PAID'
                                        ? 'bg-tertiary-container text-on-tertiary-container'
                                        : ins.status === 'PARTIAL'
                                        ? 'bg-secondary-container text-on-secondary-container'
                                        : 'bg-error-container text-on-error-container'
                                    }`}
                                  >
                                    {ins.status}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Installment Cards */}
                    <div className="sm:hidden divide-y divide-outline-variant/50">
                      {schedule.map((ins) => {
                        const canPick = ins.remaining > 0.01;
                        const isSelected = selectedInsts.includes(ins.installmentNo);
                        return (
                          <button
                            key={ins.installmentNo}
                            type="button"
                            disabled={!canPick}
                            onClick={() => canPick && toggleInstallment(ins)}
                            className={`w-full p-3.5 text-left flex items-center justify-between gap-3 transition-colors ${
                              canPick ? 'cursor-pointer' : 'cursor-default opacity-80'
                            } ${isSelected ? 'bg-primary-container/35' : ''}`}
                          >
                            <div>
                              <div className="text-xs font-bold text-on-surface">
                                Installment {ins.installmentNo}
                              </div>
                              <div className="text-[11px] text-on-surface-variant">
                                Due {safeFormatDate(ins.dueDate)} · Total {formatCurrency(ins.amount)}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div
                                className={`text-xs font-bold tabular-nums ${
                                  canPick ? 'text-error' : 'text-tertiary'
                                }`}
                              >
                                {canPick ? `${formatCurrency(ins.remaining)} due` : 'Cleared'}
                              </div>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold mt-0.5 ${
                                  ins.status === 'PAID'
                                    ? 'bg-tertiary-container text-on-tertiary-container'
                                    : ins.status === 'PARTIAL'
                                    ? 'bg-secondary-container text-on-secondary-container'
                                    : 'bg-error-container text-on-error-container'
                                }`}
                              >
                                {ins.status}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </M3Card>
            )}
          </div>

          {/* Right Column (5/12): Sticky Payment Entry Card */}
          <div className="lg:col-span-5 lg:sticky lg:top-4">
            {enrollment.status !== 'ONGOING' ? (
              <M3Card variant="outlined" className="p-5">
                <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-error-container/50 text-on-error-container text-sm">
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">Payments Disabled</div>
                    <p className="text-xs mt-1">
                      This enrollment status is <strong>{enrollment.status}</strong>. Select an active
                      enrollment to collect fees.
                    </p>
                  </div>
                </div>
              </M3Card>
            ) : outstandingBalance <= 0.01 ? (
              <M3Card variant="elevated" className="p-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-tertiary-container text-on-tertiary-container flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h4 className="text-base font-bold text-on-surface">All Fees Cleared</h4>
                <p className="text-xs text-on-surface-variant">
                  This student has ₹0.00 pending balance for this enrollment.
                </p>
                <div className="pt-2 flex justify-center gap-2">
                  <M3Button
                    variant="tonal"
                    size="sm"
                    onClick={() =>
                      navigate(`/ledger?studentId=${selectedStudent._id}&enrollmentId=${enrollment._id}`)
                    }
                  >
                    Open Ledger
                  </M3Button>
                  <M3Button variant="outlined" size="sm" onClick={resetFlow}>
                    New Search
                  </M3Button>
                </div>
              </M3Card>
            ) : (
              <M3Card variant="elevated" className="p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-base font-bold text-on-surface flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-primary" />
                    <span>Payment Details</span>
                  </h4>
                  {amount && (
                    <button
                      type="button"
                      onClick={() => {
                        setAmount('');
                        setSelectedInsts([]);
                      }}
                      className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Quick Amount Chips */}
                {dueInstallments.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                      Quick Select
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {dueInstallments.map((ins) => {
                        const isSelected = selectedInsts.includes(ins.installmentNo);
                        return (
                          <M3Chip
                            key={ins.installmentNo}
                            selected={isSelected}
                            onClick={() => toggleInstallment(ins)}
                          >
                            <span>Inst {ins.installmentNo}</span>
                            <span className="tabular-nums opacity-85">
                              {formatCurrency(ins.remaining)}
                            </span>
                          </M3Chip>
                        );
                      })}
                      <M3Chip
                        selected={Math.abs(numericAmount - outstandingBalance) < 0.01 && numericAmount > 0}
                        onClick={selectFullBalance}
                      >
                        <span>Full Balance</span>
                        <span className="tabular-nums opacity-85">{formatCurrency(outstandingBalance)}</span>
                      </M3Chip>
                    </div>
                  </div>
                )}

                {/* Large Tabular Amount Input */}
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                    Amount to Collect (₹) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-bold text-on-surface-variant">
                      ₹
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={amount}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^0-9.]/g, '');
                        const parts = raw.split('.');
                        const cleaned = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : raw;
                        setAmount(cleaned);
                        setSelectedInsts([]);
                      }}
                      placeholder="0.00"
                      className="w-full h-13 pl-9 pr-4 rounded-2xl bg-surface-container border border-outline-variant text-xl font-bold tabular-nums text-on-surface placeholder:text-on-surface-variant/40 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all"
                    />
                  </div>
                  {numericAmount > outstandingBalance + 0.01 ? (
                    <p className="text-xs font-medium text-error mt-1.5">
                      Amount cannot exceed outstanding balance ({formatCurrency(outstandingBalance)}).
                    </p>
                  ) : numericAmount > 0 ? (
                    <p className="text-xs text-on-surface-variant mt-1.5">
                      Balance after payment:{' '}
                      <strong className="text-on-surface tabular-nums">
                        {formatCurrency(balanceAfterPayment)}
                      </strong>
                    </p>
                  ) : null}
                </div>

                {/* Single-Tap M3 Payment Mode Selector */}
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-on-surface-variant">
                    Payment Mode *
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {PAYMENT_MODES.map((m) => {
                      const ModeIcon = m.icon;
                      const active = paymentMode === m.value;
                      return (
                        <button
                          key={m.value}
                          type="button"
                          onClick={() => setPaymentMode(m.value)}
                          className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                            active
                              ? 'bg-secondary-container text-on-secondary-container border-primary/40 shadow-2xs'
                              : 'bg-surface-container-low text-on-surface-variant border-outline-variant/70 hover:bg-surface-container'
                          }`}
                        >
                          <ModeIcon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Mode-specific fields */}
                {paymentMode === 'CHEQUE' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/60">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                        Bank Name *
                      </label>
                      <input
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="e.g. SBI, HDFC Bank"
                        className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                        Cheque Number *
                      </label>
                      <input
                        value={chequeNumber}
                        onChange={(e) => setChequeNumber(e.target.value)}
                        placeholder="6-digit number"
                        className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                        Cheque Date *
                      </label>
                      <input
                        type="date"
                        value={chequeDate}
                        onChange={(e) => setChequeDate(e.target.value)}
                        className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-primary"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                      Reference / UTR Note (optional)
                    </label>
                    <input
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      placeholder={selectedModeMeta.hint}
                      className="w-full h-10 px-3.5 rounded-xl bg-surface-container border border-outline-variant text-xs text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary"
                    />
                  </div>
                )}

                {/* Authorized Receiver Bar */}
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-surface-container-low text-xs">
                  <div className="flex items-center gap-2 text-on-surface-variant">
                    <UserCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>
                      Receiver: <strong className="text-on-surface">{user?.name || 'Staff'}</strong>
                    </span>
                  </div>
                  <span className="text-[11px] text-on-surface-variant">FIFO installment auto-fill</span>
                </div>

                {/* Primary CTA */}
                <M3Button
                  variant="filled"
                  size="lg"
                  fullWidth
                  disabled={!canSubmit}
                  onClick={() => createPaymentMutation.mutate()}
                >
                  {createPaymentMutation.isPending ? (
                    <span>Recording Payment...</span>
                  ) : numericAmount > 0 ? (
                    <span>Confirm &amp; Collect {formatCurrency(numericAmount)}</span>
                  ) : (
                    <span>Enter Payment Amount</span>
                  )}
                </M3Button>
              </M3Card>
            )}
          </div>
        </div>
      )}

      {/* STEP 4: Clean M3 Success & Receipt Actions */}
      {step === 'success' && result && selectedStudent && enrollment && (
        <div className="max-w-xl mx-auto">
          <M3Card variant="elevated" className="p-6 sm:p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-full bg-tertiary-container text-on-tertiary-container flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-on-surface">Payment Collected</h2>
              <p className="text-sm text-on-surface-variant">
                Recorded{' '}
                <strong className="text-on-surface tabular-nums">
                  {formatCurrency(result.payment.amount)}
                </strong>{' '}
                for <strong className="text-on-surface">{selectedStudent.firstName} {selectedStudent.lastName}</strong>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-surface-container-low text-left text-xs">
              <div>
                <div className="text-on-surface-variant">Receipt Number</div>
                <div className="font-mono font-bold text-primary text-sm mt-0.5">
                  {result.receiptNumber}
                </div>
              </div>
              <div>
                <div className="text-on-surface-variant">Payment Mode</div>
                <div className="font-semibold text-on-surface text-sm mt-0.5">
                  {result.payment.paymentMode}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
              <M3Button
                variant="filled"
                size="md"
                onClick={() => fetchAndShowReceipt(result.payment._id)}
                disabled={loadingReceipt}
              >
                <Eye className="w-4 h-4" />
                <span>{loadingReceipt ? 'Loading Receipt...' : 'View & Print Receipt'}</span>
              </M3Button>
              <M3Button variant="tonal" size="md" onClick={resetFlow}>
                Collect Another
              </M3Button>
              <M3Button
                variant="outlined"
                size="md"
                onClick={() =>
                  navigate(`/ledger?studentId=${selectedStudent._id}&enrollmentId=${enrollment._id}`)
                }
              >
                <span>Open Ledger</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </M3Button>
            </div>
          </M3Card>

          {/* Official Receipt Preview Modal */}
          <Modal
            isOpen={showReceiptModal}
            onClose={() => setShowReceiptModal(false)}
            title="Official Receipt Preview"
            maxWidth="max-w-5xl"
          >
            {receiptData && (
              <div className="space-y-4">
                <div className="no-print flex items-center justify-end gap-2">
                  <M3Button variant="outlined" size="sm" onClick={downloadPDF} disabled={downloadingPdf}>
                    <Download className="w-4 h-4" />
                    <span>{downloadingPdf ? 'Generating...' : 'Download PDF'}</span>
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
        </div>
      )}
    </div>
  );
}
