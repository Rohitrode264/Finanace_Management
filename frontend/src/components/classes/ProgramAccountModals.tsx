import { type ReactNode, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    AlertCircle,
    CalendarClock,
    Check,
    CheckCircle2,
    Clock,
    FileCheck2,
    Info,
    X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { M3Button } from '../m3/M3Components';
import { SecureTabUnlock } from '../ui/SecureTabUnlock';
import { useSecureTabsStore } from '../../store/secureTabsStore';
import { classesService } from '../../api/services/classes.service';
import { formatCurrency } from '../../utils/currency';
import { formatProgramDate, toDateInputValue } from '../../utils/programDates';
import type {
    ProgramAccountStatus,
    ProgramAccountSummary,
    PublicProgramAccountSummary,
    SettlementPreviewStudent,
} from '../../types';

const PRESET_REASONS = [
    'Dropped out mid-session',
    'Left institute / Migrated',
    'Written off at program expiry',
    'Settled by management',
] as const;

function getApiErrorMessage(err: unknown, fallback: string): string {
    if (err && typeof err === 'object' && 'response' in err) {
        const resp = (err as { response?: { data?: { error?: string; message?: string } } }).response;
        if (resp?.data?.error) return resp.data.error;
        if (resp?.data?.message) return resp.data.message;
    }
    if (err instanceof Error && err.message) return err.message;
    return fallback;
}

function getAcademicYearEndDate(academicYear?: string): string | null {
    if (!academicYear) return null;
    const match = /^(\d{4})-(\d{2,4})$/.exec(academicYear.trim());
    if (!match) return null;
    const startYear = Number(match[1]);
    const endPart = match[2];
    const fullEndYear =
        endPart.length === 2
            ? Math.floor(startYear / 100) * 100 + Number(endPart)
            : Number(endPart);
    return `${fullEndYear}-03-31`;
}

function M3DialogFrame({
    open,
    onClose,
    maxWidthClass = 'max-w-[500px]',
    children,
}: {
    open: boolean;
    onClose: () => void;
    maxWidthClass?: string;
    children: ReactNode;
}) {
    useEffect(() => {
        if (!open) return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => {
            document.body.style.overflow = prev;
            window.removeEventListener('keydown', onKey);
        };
    }, [open, onClose]);

    if (!open) return null;

    return createPortal(
        <div className="fixed inset-0 z-[99999] flex items-end sm:items-center justify-center p-0 sm:p-6">
            <div
                onClick={onClose}
                className="fixed inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity"
            />
            <div
                role="dialog"
                aria-modal="true"
                onClick={(e) => e.stopPropagation()}
                className={`relative z-10 w-full ${maxWidthClass} max-h-[92dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-surface-container-lowest border border-outline-variant/65 shadow-[0_12px_40px_rgba(0,0,0,0.16)] overflow-hidden`}
            >
                {children}
            </div>
        </div>,
        document.body
    );
}

export function ProgramAccountStatusBadge({
    summary,
}: {
    summary?: PublicProgramAccountSummary | ProgramAccountSummary;
}) {
    if (!summary) {
        return (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-surface-container text-on-surface-variant">
                Active in accounts
            </span>
        );
    }

    const styles: Record<
        ProgramAccountStatus,
        { label: string; cls: string; dotCls: string }
    > = {
        ACTIVE: {
            label: 'Active · In accounts',
            cls: 'bg-tertiary-container/80 text-on-tertiary-container',
            dotCls: 'bg-tertiary',
        },
        NO_EXPIRY: {
            label: 'No expiry · In accounts',
            cls: 'bg-surface-container text-on-surface-variant border border-outline-variant/60',
            dotCls: 'bg-outline',
        },
        EXPIRED_PENDING_CLEARANCE: {
            label: 'Expired · Held in accounts',
            cls: 'bg-warning-container text-on-warning-container border border-warning/25',
            dotCls: 'bg-warning',
        },
        EXPIRED_SETTLED: {
            label: 'Closed · Fees cleared',
            cls: 'bg-primary-container/75 text-on-primary-container',
            dotCls: 'bg-primary',
        },
        EXPIRED_CLOSED_WITH_REASON: {
            label: 'Closed · Settled w/ reason',
            cls: 'bg-secondary-container text-on-secondary-container',
            dotCls: 'bg-on-surface-variant',
        },
    };

    const current = styles[summary.status];
    return (
        <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${current.cls}`}
        >
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${current.dotCls}`} />
            <span>{current.label}</span>
        </span>
    );
}

function EditExpirationForm({
    classId,
    classNameLabel,
    academicYear,
    initialDate,
    onClose,
    onSuccess,
}: {
    classId: string;
    classNameLabel: string;
    academicYear?: string;
    initialDate: string;
    onClose: () => void;
    onSuccess?: () => void;
}) {
    const qc = useQueryClient();
    const [expiresAt, setExpiresAt] = useState(initialDate);

    const mutation = useMutation({
        mutationFn: () => classesService.updateExpiration(classId, expiresAt),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['academic-classes'] });
            qc.invalidateQueries({ queryKey: ['academic-class'] });
            qc.invalidateQueries({ queryKey: ['class-settlement-preview'] });
            qc.invalidateQueries({ queryKey: ['eagle-eye'] });
            qc.invalidateQueries({ queryKey: ['dashboard'] });
            qc.invalidateQueries({ queryKey: ['report-daily'] });
            toast.success('Program expiration date updated');
            onSuccess?.();
            onClose();
        },
        onError: (err) => {
            toast.error(getApiErrorMessage(err, 'Failed to update expiration date'));
        },
    });

    const ayEnd = getAcademicYearEndDate(academicYear);
    const now = new Date();
    const monthEnd = toDateInputValue(
        new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString()
    );
    const todayIso = toDateInputValue(now.toISOString());

    const quickDates = [
        ...(ayEnd ? [{ label: `End of AY (${ayEnd})`, value: ayEnd }] : []),
        { label: 'End of month', value: monthEnd },
        { label: 'Today', value: todayIso },
    ];

    return (
        <>
            <div className="px-6 pt-6 pb-4 border-b border-outline-variant/50 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-primary-container/70 text-primary flex items-center justify-center shrink-0">
                        <CalendarClock className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <h3 className="text-lg font-medium tracking-tight text-on-surface leading-snug">
                            Program expiration date
                        </h3>
                        <p className="text-xs text-on-surface-variant mt-0.5 truncate">
                            {classNameLabel}
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close dialog"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer shrink-0"
                >
                    <X className="w-4 h-4" />
                </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
                <div>
                    <label
                        htmlFor="edit-program-expiry"
                        className="block text-xs font-medium text-on-surface-variant mb-2"
                    >
                        Ends on
                    </label>
                    <input
                        id="edit-program-expiry"
                        type="date"
                        value={expiresAt}
                        onChange={(e) => setExpiresAt(e.target.value)}
                        className="w-full h-12 px-4 rounded-xl bg-surface-container-lowest border border-outline hover:border-on-surface focus:border-primary focus:ring-1 focus:ring-primary text-sm text-on-surface outline-none transition-colors"
                    />
                </div>

                <div className="space-y-2">
                    <div className="text-[11px] font-medium text-on-surface-variant">
                        Quick dates
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {quickDates.map((q) => (
                            <button
                                key={q.label}
                                type="button"
                                onClick={() => setExpiresAt(q.value)}
                                className={`h-8 px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                                    expiresAt === q.value
                                        ? 'bg-primary-container border-primary/40 text-on-primary-container'
                                        : 'bg-surface-container-low border-outline-variant/70 text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                                }`}
                            >
                                {q.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-surface-container-low text-xs text-on-surface-variant leading-relaxed">
                    <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>
                        Active through the end of this date. Once expired, totals leave active Accounts automatically when all fees are paid or remaining unpaid students are settled with a reason.
                    </span>
                </div>
            </div>

            <div className="px-6 py-4 border-t border-outline-variant/50 flex items-center justify-end gap-2 bg-surface-container-lowest">
                <M3Button type="button" variant="text" size="sm" onClick={onClose}>
                    Cancel
                </M3Button>
                <M3Button
                    type="button"
                    variant="filled"
                    size="sm"
                    disabled={!expiresAt || mutation.isPending}
                    onClick={() => mutation.mutate()}
                >
                    {mutation.isPending ? 'Saving...' : 'Save date'}
                </M3Button>
            </div>
        </>
    );
}

export function EditExpirationModal({
    open,
    onClose,
    classId,
    classNameLabel,
    academicYear,
    currentExpiresAt,
    onSuccess,
}: {
    open: boolean;
    onClose: () => void;
    classId: string | null;
    classNameLabel: string;
    academicYear?: string;
    currentExpiresAt?: string | null;
    onSuccess?: () => void;
}) {
    const initialDate = toDateInputValue(currentExpiresAt);
    return (
        <M3DialogFrame open={open && Boolean(classId)} onClose={onClose} maxWidthClass="max-w-[460px]">
            {classId && (
                <EditExpirationForm
                    key={`${classId}-${initialDate}`}
                    classId={classId}
                    classNameLabel={classNameLabel}
                    academicYear={academicYear}
                    initialDate={initialDate}
                    onClose={onClose}
                    onSuccess={onSuccess}
                />
            )}
        </M3DialogFrame>
    );
}

function SettleRemainingForm({
    classId,
    className,
    academicYear,
    summary,
    unpaidStudents,
    onClose,
    onSuccess,
}: {
    classId: string;
    className: string;
    academicYear: string;
    summary: ProgramAccountSummary;
    unpaidStudents: SettlementPreviewStudent[];
    onClose: () => void;
    onSuccess?: () => void;
}) {
    const qc = useQueryClient();
    const [bulkReason, setBulkReason] = useState('');
    const [closureNote, setClosureNote] = useState(summary.closureNote ?? '');
    const [reasons, setReasons] = useState<Record<string, string>>(() => {
        const init: Record<string, string> = {};
        for (const s of unpaidStudents) {
            init[s.enrollmentId] = s.accountSettlement?.reason ?? '';
        }
        return init;
    });

    const settleMutation = useMutation({
        mutationFn: () =>
            classesService.settleAccounts(classId, {
                settlements: unpaidStudents.map((s) => ({
                    enrollmentId: s.enrollmentId,
                    reason: (reasons[s.enrollmentId] ?? '').trim(),
                })),
                closureNote: closureNote.trim() || undefined,
            }),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ['academic-classes'] });
            qc.invalidateQueries({ queryKey: ['academic-class'] });
            qc.invalidateQueries({ queryKey: ['class-enrollments'] });
            qc.invalidateQueries({ queryKey: ['class-settlement-preview'] });
            qc.invalidateQueries({ queryKey: ['eagle-eye'] });
            qc.invalidateQueries({ queryKey: ['dashboard'] });
            qc.invalidateQueries({ queryKey: ['report-daily'] });
            toast.success('Closure reasons saved; session removed from active accounts.');
            onSuccess?.();
            onClose();
        },
        onError: (err) => {
            toast.error(getApiErrorMessage(err, 'Failed to close session accounts'));
        },
    });

    const applyBulkReason = (reasonText: string) => {
        const val = reasonText.trim();
        if (!val) return;
        const next: Record<string, string> = {};
        for (const s of unpaidStudents) {
            next[s.enrollmentId] = val;
        }
        setReasons(next);
    };

    const filledCount = unpaidStudents.filter(
        (s) => (reasons[s.enrollmentId] ?? '').trim().length >= 3
    ).length;
    const allReasonsValid = unpaidStudents.length > 0 && filledCount === unpaidStudents.length;
    const clearedPct =
        summary.totalStudents > 0
            ? Math.round((summary.paidStudents / summary.totalStudents) * 100)
            : 0;

    return (
        <>
            {/* Google M3 Dialog Header */}
            <div className="px-6 pt-6 pb-4 border-b border-outline-variant/50 flex items-start justify-between gap-4 shrink-0">
                <div className="flex items-start gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-warning-container text-on-warning-container flex items-center justify-center shrink-0">
                        <FileCheck2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <h3 className="text-lg sm:text-xl font-medium tracking-tight text-on-surface leading-snug">
                            Close expired session in accounts
                        </h3>
                        <p className="text-xs text-on-surface-variant mt-0.5 truncate">
                            {className} · {academicYear} · Ended {formatProgramDate(summary.expiresAt)}
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close dialog"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer shrink-0"
                >
                    <X className="w-4 h-4" />
                </button>
            </div>

            {/* Scrollable Body */}
            <div className="px-6 py-5 space-y-5 overflow-y-auto no-scrollbar">
                {/* Google Billing–style Segmented Progress Meter */}
                <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/55 space-y-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="text-sm font-medium text-on-surface">
                            <span className="font-semibold tabular-nums">{summary.paidStudents}</span> of{' '}
                            <span className="font-semibold tabular-nums">{summary.totalStudents}</span> students cleared
                        </div>
                        <div className="text-xs font-medium text-on-surface-variant tabular-nums">
                            {summary.unpaidStudents} unpaid ·{' '}
                            <span className="font-semibold text-on-surface">
                                {formatCurrency(summary.totalOutstanding)}
                            </span>
                        </div>
                    </div>

                    <div className="w-full h-2 rounded-full bg-warning-container overflow-hidden flex">
                        <div
                            className="h-full bg-tertiary transition-all duration-300"
                            style={{ width: `${clearedPct}%` }}
                        />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-tertiary" />
                            Paid full ({summary.paidStudents})
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-warning" />
                            Pending closure reason ({summary.unpaidStudents})
                        </span>
                    </div>
                </div>

                {/* Calm Ledger Preservation Callout */}
                <div className="flex items-start gap-2.5 px-4 py-3 rounded-2xl bg-surface-container text-xs text-on-surface-variant leading-relaxed">
                    <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>
                        Closing removes this session&apos;s collected and balance figures from active Accounts totals. Individual student balances remain marked unpaid in their fee ledgers.
                    </span>
                </div>

                {!summary.isExpired ? (
                    <div className="flex items-start gap-2.5 p-4 rounded-2xl bg-warning-container text-on-warning-container text-xs font-medium">
                        <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                            {summary.expiresAt
                                ? `Program ends on ${formatProgramDate(summary.expiresAt)}. Remaining fee closure becomes available after that date.`
                                : 'Set an expiration date on this program first to enable account closure.'}
                        </span>
                    </div>
                ) : unpaidStudents.length === 0 ? (
                    <div className="flex items-center gap-2.5 p-4 rounded-2xl bg-tertiary-container/70 text-on-tertiary-container text-xs font-medium">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>All students have cleared their fees. No settlement reason is required.</span>
                    </div>
                ) : (
                    <>
                        {/* Bulk Reason Picker */}
                        <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-on-surface">
                                    Apply a reason across all {unpaidStudents.length} remaining students
                                </span>
                            </div>

                            <div className="flex flex-wrap gap-1.5">
                                {PRESET_REASONS.map((preset) => (
                                    <button
                                        key={preset}
                                        type="button"
                                        onClick={() => {
                                            setBulkReason(preset);
                                            applyBulkReason(preset);
                                        }}
                                        className="h-7 px-3 rounded-full text-[11px] font-medium bg-surface-container-low border border-outline-variant/75 text-on-surface-variant hover:bg-primary-container/50 hover:text-on-primary-container hover:border-primary/35 transition-colors cursor-pointer"
                                    >
                                        {preset}
                                    </button>
                                ))}
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                    type="text"
                                    value={bulkReason}
                                    onChange={(e) => setBulkReason(e.target.value)}
                                    placeholder="Or type a common reason for all remaining students..."
                                    className="flex-1 h-10 px-3.5 rounded-xl bg-surface-container-lowest border border-outline/75 focus:border-primary focus:ring-1 focus:ring-primary text-xs text-on-surface outline-none transition-colors"
                                />
                                <M3Button
                                    type="button"
                                    variant="tonal"
                                    size="sm"
                                    disabled={bulkReason.trim().length < 3}
                                    onClick={() => applyBulkReason(bulkReason)}
                                >
                                    Apply to all
                                </M3Button>
                            </div>
                        </div>

                        {/* Minimal Hairline Student Rows */}
                        <div className="rounded-2xl border border-outline-variant/65 divide-y divide-outline-variant/45 overflow-hidden bg-surface-container-lowest">
                            {unpaidStudents.map((s) => {
                                const val = reasons[s.enrollmentId] ?? '';
                                const valid = val.trim().length >= 3;
                                return (
                                    <div
                                        key={s.enrollmentId}
                                        className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center gap-3 hover:bg-surface-container-low/45 transition-colors"
                                    >
                                        <div className="flex items-center gap-3 min-w-0 sm:w-[44%]">
                                            <div className="w-8 h-8 rounded-full bg-surface-container-high text-on-surface-variant flex items-center justify-center text-xs font-semibold shrink-0">
                                                {s.name.charAt(0).toUpperCase()}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="text-xs font-semibold text-on-surface truncate">
                                                    {s.name}
                                                </div>
                                                <div className="text-[11px] text-on-surface-variant tabular-nums truncate">
                                                    <span className="font-mono">{s.admissionNumber}</span> ·{' '}
                                                    <span className="font-medium text-on-surface">
                                                        {formatCurrency(s.outstanding)}
                                                    </span>{' '}
                                                    unpaid
                                                </div>
                                            </div>
                                        </div>

                                        <div className="relative flex-1 min-w-0">
                                            <input
                                                type="text"
                                                value={val}
                                                onChange={(e) =>
                                                    setReasons((prev) => ({
                                                        ...prev,
                                                        [s.enrollmentId]: e.target.value,
                                                    }))
                                                }
                                                placeholder="Reason for non-payment..."
                                                className={`w-full h-9 pl-3 pr-8 rounded-xl bg-surface-container-low border text-xs text-on-surface outline-none transition-colors ${
                                                    valid
                                                        ? 'border-outline-variant focus:border-primary bg-surface-container-lowest'
                                                        : 'border-outline/60 focus:border-primary'
                                                }`}
                                            />
                                            {valid && (
                                                <Check
                                                    size={14}
                                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-tertiary pointer-events-none"
                                                />
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <div>
                            <label className="block text-xs font-medium text-on-surface-variant mb-1.5">
                                Session closure note (optional)
                            </label>
                            <input
                                type="text"
                                value={closureNote}
                                onChange={(e) => setClosureNote(e.target.value)}
                                placeholder="Optional note for accounts audit..."
                                className="w-full h-10 px-3.5 rounded-xl bg-surface-container-lowest border border-outline/75 focus:border-primary focus:ring-1 focus:ring-primary text-xs text-on-surface outline-none transition-colors"
                            />
                        </div>
                    </>
                )}
            </div>

            {/* Pinned Google Dialog Footer */}
            <div className="px-6 py-4 border-t border-outline-variant/50 flex flex-wrap items-center justify-between gap-3 bg-surface-container-lowest shrink-0">
                <div className="text-xs text-on-surface-variant tabular-nums">
                    {summary.isExpired && unpaidStudents.length > 0 ? (
                        <span className="inline-flex items-center gap-1.5">
                            {allReasonsValid ? (
                                <>
                                    <CheckCircle2 className="w-3.5 h-3.5 text-tertiary" />
                                    <span>All {unpaidStudents.length} reasons ready</span>
                                </>
                            ) : (
                                <>
                                    <AlertCircle className="w-3.5 h-3.5 text-warning" />
                                    <span>
                                        {filledCount} of {unpaidStudents.length} reasons entered
                                    </span>
                                </>
                            )}
                        </span>
                    ) : null}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                    <M3Button type="button" variant="text" size="sm" onClick={onClose}>
                        Cancel
                    </M3Button>
                    {summary.isExpired && unpaidStudents.length > 0 && (
                        <M3Button
                            type="button"
                            variant="filled"
                            size="sm"
                            disabled={!allReasonsValid || settleMutation.isPending}
                            onClick={() => settleMutation.mutate()}
                        >
                            {settleMutation.isPending ? 'Closing...' : 'Close in accounts'}
                        </M3Button>
                    )}
                </div>
            </div>
        </>
    );
}

export function SettleRemainingModal({
    open,
    onClose,
    classId,
    onSuccess,
}: {
    open: boolean;
    onClose: () => void;
    classId: string | null;
    onSuccess?: () => void;
}) {
    const unlocked = useSecureTabsStore((s) => s.unlocked);

    const { data, isLoading, isError } = useQuery({
        queryKey: ['class-settlement-preview', classId],
        queryFn: () => classesService.getSettlementPreview(classId!),
        enabled: open && Boolean(classId) && unlocked,
    });

    if (!open || !classId) return null;

    if (!unlocked) {
        return (
            <SecureTabUnlock
                onClose={() => {
                    if (!useSecureTabsStore.getState().unlocked) {
                        onClose();
                    }
                }}
            />
        );
    }

    const preview = data?.data?.data;

    return (
        <M3DialogFrame open={open && Boolean(classId)} onClose={onClose} maxWidthClass="max-w-[700px]">
            {isLoading ? (
                <div className="p-6 space-y-4">
                    <div className="h-12 rounded-2xl bg-surface-container animate-pulse" />
                    <div className="h-24 rounded-2xl bg-surface-container animate-pulse" />
                    <div className="h-40 rounded-2xl bg-surface-container animate-pulse" />
                </div>
            ) : isError || !preview ? (
                <div className="p-8 text-center space-y-3">
                    <p className="text-sm text-on-surface-variant">
                        Unable to load remaining students for this program.
                    </p>
                    <M3Button type="button" variant="text" size="sm" onClick={onClose}>
                        Close
                    </M3Button>
                </div>
            ) : (
                <SettleRemainingForm
                    key={`${preview.classId}-${preview.summary.unpaidStudents}-${preview.summary.settledUnpaidStudents}`}
                    classId={preview.classId}
                    className={preview.className}
                    academicYear={preview.academicYear}
                    summary={preview.summary}
                    unpaidStudents={preview.unpaidStudents}
                    onClose={onClose}
                    onSuccess={onSuccess}
                />
            )}
        </M3DialogFrame>
    );
}
