import { Types } from 'mongoose';
import { IAcademicClass } from '../models/AcademicClass.model';
import { Enrollment, IAccountSettlement, IEnrollment } from '../models/Enrollment.model';
import { LedgerEntry } from '../models/LedgerEntry.model';

export type ProgramAccountStatus =
    | 'ACTIVE'
    | 'NO_EXPIRY'
    | 'EXPIRED_SETTLED'
    | 'EXPIRED_CLOSED_WITH_REASON'
    | 'EXPIRED_PENDING_CLEARANCE';

export interface ProgramAccountSummary {
    classId: string;
    expiresAt: string | null;
    isExpired: boolean;
    status: ProgramAccountStatus;
    includedInAccounts: boolean;
    totalStudents: number;
    paidStudents: number;
    unpaidStudents: number;
    unsettledStudents: number;
    settledUnpaidStudents: number;
    totalNetFee: number;
    totalCollected: number;
    totalOutstanding: number;
    unsettledOutstanding: number;
    closedAt: string | null;
    closureNote: string | null;
    inclusionReason: string | null;
}

export interface PublicProgramAccountSummary {
    classId: string;
    expiresAt: string | null;
    isExpired: boolean;
    status: ProgramAccountStatus;
    includedInAccounts: boolean;
    totalStudents: number;
    paidStudents: number;
    unpaidStudents: number;
    unsettledStudents: number;
    settledUnpaidStudents: number;
    closedAt: string | null;
    closureNote: string | null;
    inclusionReason: string | null;
}

/** Strips cumulative rupee totals before attaching summary to unrestricted /classes endpoints. */
export function toPublicProgramAccountSummary(
    summary: ProgramAccountSummary
): PublicProgramAccountSummary {
    return {
        classId: summary.classId,
        expiresAt: summary.expiresAt,
        isExpired: summary.isExpired,
        status: summary.status,
        includedInAccounts: summary.includedInAccounts,
        totalStudents: summary.totalStudents,
        paidStudents: summary.paidStudents,
        unpaidStudents: summary.unpaidStudents,
        unsettledStudents: summary.unsettledStudents,
        settledUnpaidStudents: summary.settledUnpaidStudents,
        closedAt: summary.closedAt,
        closureNote: summary.closureNote,
        inclusionReason: summary.inclusionReason,
    };
}

export interface ComputedEnrollmentFinancials {
    enrollment: IEnrollment;
    paid: number;
    outstanding: number;
    accountSettlement: IAccountSettlement | null;
}

function round2(n: number): number {
    return Math.round(n * 100) / 100;
}

/**
 * Parses a date input (YYYY-MM-DD or ISO timestamp) into end-of-day (23:59:59.999) local time.
 * Ensures a program stays active through its entire expiration calendar date and expires after that date ends.
 */
export function parseEndOfDayDate(input: string | Date): Date {
    if (typeof input === 'string') {
        const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
        if (ymdMatch) {
            const year = Number(ymdMatch[1]);
            const month = Number(ymdMatch[2]);
            const day = Number(ymdMatch[3]);
            return new Date(year, month - 1, day, 23, 59, 59, 999);
        }
    }
    const parsed = new Date(input);
    if (Number.isNaN(parsed.getTime())) {
        throw new Error('Invalid expiration date');
    }
    parsed.setHours(23, 59, 59, 999);
    return parsed;
}

/**
 * Checks whether a program's expiration date has elapsed relative to referenceDate.
 */
export function isProgramExpired(
    expiresAt?: Date | string | null,
    referenceDate: Date = new Date()
): boolean {
    if (!expiresAt) return false;
    const endOfExpiry = parseEndOfDayDate(expiresAt);
    return endOfExpiry.getTime() < referenceDate.getTime();
}

export function formatShortDateLabel(date: Date | string): string {
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) return 'N/A';
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatClassDisplayName(acClass: {
    section?: string;
    templateId?: { grade?: string; stream?: string | null; board?: string | null } | Types.ObjectId | null;
}): string {
    const tpl =
        acClass.templateId && typeof acClass.templateId === 'object' && 'grade' in acClass.templateId
            ? acClass.templateId
            : null;
    const baseName = tpl
        ? `${tpl.grade}${tpl.stream ? ` (${tpl.stream})` : ''}${tpl.board ? ` — ${tpl.board}` : ''}`
        : acClass.section || 'Unknown Class';
    return `${baseName} (Sec: ${acClass.section || '-'})`;
}

interface LedgerBalanceAggRow {
    _id: Types.ObjectId;
    totalCredits: number;
    totalDebits: number;
}

/**
 * Computes exact ledger-derived paid & outstanding amounts for a batch of enrollments in one query.
 */
export async function computeEnrollmentFinancialsBatch(
    enrollments: IEnrollment[]
): Promise<Map<string, ComputedEnrollmentFinancials>> {
    const result = new Map<string, ComputedEnrollmentFinancials>();
    if (enrollments.length === 0) return result;

    const ids = enrollments.map((e) => e._id);
    const aggRows = await LedgerEntry.aggregate<LedgerBalanceAggRow>([
        { $match: { enrollmentId: { $in: ids } } },
        {
            $group: {
                _id: '$enrollmentId',
                totalCredits: {
                    $sum: { $cond: [{ $eq: ['$type', 'CREDIT'] }, '$amount', 0] },
                },
                totalDebits: {
                    $sum: { $cond: [{ $eq: ['$type', 'DEBIT'] }, '$amount', 0] },
                },
            },
        },
    ]);

    const aggMap = new Map<string, LedgerBalanceAggRow>();
    for (const row of aggRows) {
        aggMap.set(row._id.toString(), row);
    }

    for (const enrollment of enrollments) {
        const key = enrollment._id.toString();
        const agg = aggMap.get(key);
        const totalCredits = agg?.totalCredits ?? 0;
        const totalDebits = agg?.totalDebits ?? 0;
        const outstanding = Math.max(0, round2(enrollment.totalFee + totalDebits - totalCredits));
        const paid = Math.max(0, round2(enrollment.netFee - outstanding));

        result.set(key, {
            enrollment,
            paid,
            outstanding,
            accountSettlement: enrollment.accountSettlement ?? null,
        });
    }

    return result;
}

/**
 * Computes expiry & accounts-inclusion summaries for a list of AcademicClass documents.
 */
export async function summarizeClassesAccounts(
    classes: IAcademicClass[],
    referenceDate: Date = new Date()
): Promise<{
    summaryByClassId: Map<string, ProgramAccountSummary>;
    financialsByClassId: Map<string, ComputedEnrollmentFinancials[]>;
}> {
    const summaryByClassId = new Map<string, ProgramAccountSummary>();
    const financialsByClassId = new Map<string, ComputedEnrollmentFinancials[]>();

    if (classes.length === 0) {
        return { summaryByClassId, financialsByClassId };
    }

    const classIds = classes.map((c) => c._id);
    const enrollments = (await Enrollment.find({
        academicClassId: { $in: classIds },
        status: { $ne: 'CANCELLED' },
    })
        .populate('studentId', 'firstName lastName admissionNumber phone status')
        .lean()) as unknown as IEnrollment[];

    const financialsMap = await computeEnrollmentFinancialsBatch(enrollments);

    for (const e of enrollments) {
        const cid = e.academicClassId.toString();
        const fin = financialsMap.get(e._id.toString());
        if (!fin) continue;
        const list = financialsByClassId.get(cid) ?? [];
        list.push(fin);
        financialsByClassId.set(cid, list);
    }

    for (const cls of classes) {
        const cid = cls._id.toString();
        const list = financialsByClassId.get(cid) ?? [];
        const expired = isProgramExpired(cls.expiresAt, referenceDate);

        let paidStudents = 0;
        let unpaidStudents = 0;
        let unsettledStudents = 0;
        let settledUnpaidStudents = 0;
        let totalNetFee = 0;
        let totalCollected = 0;
        let totalOutstanding = 0;
        let unsettledOutstanding = 0;

        for (const item of list) {
            totalNetFee = round2(totalNetFee + item.enrollment.netFee);
            totalCollected = round2(totalCollected + item.paid);
            totalOutstanding = round2(totalOutstanding + item.outstanding);

            if (item.outstanding <= 0) {
                paidStudents += 1;
            } else {
                unpaidStudents += 1;
                if (item.accountSettlement?.reason?.trim()) {
                    settledUnpaidStudents += 1;
                } else {
                    unsettledStudents += 1;
                    unsettledOutstanding = round2(unsettledOutstanding + item.outstanding);
                }
            }
        }

        let status: ProgramAccountStatus;
        let includedInAccounts: boolean;
        let inclusionReason: string | null = null;

        if (!expired) {
            status = cls.expiresAt ? 'ACTIVE' : 'NO_EXPIRY';
            includedInAccounts = true;
        } else if (unpaidStudents === 0) {
            status = 'EXPIRED_SETTLED';
            includedInAccounts = false;
        } else if (unsettledStudents === 0) {
            status = 'EXPIRED_CLOSED_WITH_REASON';
            includedInAccounts = false;
        } else {
            status = 'EXPIRED_PENDING_CLEARANCE';
            includedInAccounts = true;
            const expiryText = cls.expiresAt ? formatShortDateLabel(cls.expiresAt) : 'past date';
            inclusionReason = `Expired on ${expiryText} — included in accounts because ${unsettledStudents} of ${list.length} students have unpaid fees without a settlement reason.`;
        }

        summaryByClassId.set(cid, {
            classId: cid,
            expiresAt: cls.expiresAt ? new Date(cls.expiresAt).toISOString() : null,
            isExpired: expired,
            status,
            includedInAccounts,
            totalStudents: list.length,
            paidStudents,
            unpaidStudents,
            unsettledStudents,
            settledUnpaidStudents,
            totalNetFee,
            totalCollected,
            totalOutstanding,
            unsettledOutstanding,
            closedAt: cls.accountsClosure?.closedAt
                ? new Date(cls.accountsClosure.closedAt).toISOString()
                : null,
            closureNote: cls.accountsClosure?.note || null,
            inclusionReason,
        });
    }

    return { summaryByClassId, financialsByClassId };
}
