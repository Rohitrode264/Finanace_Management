import { Types } from 'mongoose';
import { IAcademicClass } from '../models/AcademicClass.model';
import { IAccountSettlement, IEnrollment } from '../models/Enrollment.model';
export type ProgramAccountStatus = 'ACTIVE' | 'NO_EXPIRY' | 'EXPIRED_SETTLED' | 'EXPIRED_CLOSED_WITH_REASON' | 'EXPIRED_PENDING_CLEARANCE';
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
export declare function toPublicProgramAccountSummary(summary: ProgramAccountSummary): PublicProgramAccountSummary;
export interface ComputedEnrollmentFinancials {
    enrollment: IEnrollment;
    paid: number;
    outstanding: number;
    accountSettlement: IAccountSettlement | null;
}
/**
 * Parses a date input (YYYY-MM-DD or ISO timestamp) into end-of-day (23:59:59.999) local time.
 * Ensures a program stays active through its entire expiration calendar date and expires after that date ends.
 */
export declare function parseEndOfDayDate(input: string | Date): Date;
/**
 * Checks whether a program's expiration date has elapsed relative to referenceDate.
 */
export declare function isProgramExpired(expiresAt?: Date | string | null, referenceDate?: Date): boolean;
export declare function formatShortDateLabel(date: Date | string): string;
export declare function formatClassDisplayName(acClass: {
    section?: string;
    templateId?: {
        grade?: string;
        stream?: string | null;
        board?: string | null;
    } | Types.ObjectId | null;
}): string;
/**
 * Computes exact ledger-derived paid & outstanding amounts for a batch of enrollments in one query.
 */
export declare function computeEnrollmentFinancialsBatch(enrollments: IEnrollment[]): Promise<Map<string, ComputedEnrollmentFinancials>>;
/**
 * Computes expiry & accounts-inclusion summaries for a list of AcademicClass documents.
 */
export declare function summarizeClassesAccounts(classes: IAcademicClass[], referenceDate?: Date): Promise<{
    summaryByClassId: Map<string, ProgramAccountSummary>;
    financialsByClassId: Map<string, ComputedEnrollmentFinancials[]>;
}>;
//# sourceMappingURL=programAccounts.service.d.ts.map