import { Types } from 'mongoose';
import { IAcademicClass } from '../models/AcademicClass.model';
import { IClassTemplate } from '../models/ClassTemplate.model';
import { PublicProgramAccountSummary } from './programAccounts.service';
export interface EnrichedAcademicClass extends Record<string, unknown> {
    _id: Types.ObjectId;
    templateId: IClassTemplate | Types.ObjectId;
    academicYear: string;
    section: string;
    totalFee: number;
    installmentPlan: IAcademicClass['installmentPlan'];
    expiresAt: Date | null;
    accountsClosure: IAcademicClass['accountsClosure'];
    isActive: boolean;
    accountSummary: PublicProgramAccountSummary;
}
export declare class ClassService {
    createTemplate(params: {
        grade: string;
        stream?: string | null;
        board: IClassTemplate['board'];
        createdBy: string;
    }): Promise<IClassTemplate>;
    createAcademicClass(params: {
        templateId: string;
        academicYear: string;
        section: string;
        totalFee: number;
        installmentPlan: IAcademicClass['installmentPlan'];
        expiresAt: Date;
        createdBy: string;
        ipAddress: string;
        userAgent: string;
    }): Promise<IAcademicClass>;
    listTemplates(): Promise<IClassTemplate[]>;
    findClassesByYear(academicYear: string): Promise<EnrichedAcademicClass[]>;
    findById(id: string): Promise<EnrichedAcademicClass | null>;
    updateExpirationDate(params: {
        classId: string;
        expiresAt: Date;
        updatedBy: string;
        ipAddress: string;
        userAgent: string;
    }): Promise<EnrichedAcademicClass>;
    getSettlementPreview(classId: string): Promise<{
        classId: string;
        className: string;
        academicYear: string;
        section: string;
        summary: import("./programAccounts.service").ProgramAccountSummary;
        unpaidStudents: {
            enrollmentId: string;
            studentId: string;
            name: string;
            admissionNumber: string;
            phone: string;
            studentStatus: string;
            netFee: number;
            paid: number;
            outstanding: number;
            accountSettlement: {
                reason: string;
                unpaidAmountAtSettlement: number;
                settledAt: Date;
            } | null;
        }[];
    }>;
    /**
     * Assigns account-closure reasons to remaining unpaid students in an expired program
     * so the expired session is removed from active accounts without settling student fee balances.
     */
    settleRemainingAccounts(params: {
        classId: string;
        settlements?: Array<{
            enrollmentId: string;
            reason: string;
        }>;
        defaultReason?: string;
        closureNote?: string;
        settledBy: string;
        ipAddress: string;
        userAgent: string;
    }): Promise<EnrichedAcademicClass>;
    reopenClassAccounts(params: {
        classId: string;
        updatedBy: string;
        ipAddress: string;
        userAgent: string;
    }): Promise<EnrichedAcademicClass>;
    deactivateClass(params: {
        classId: string;
        updatedBy: string;
        ipAddress: string;
        userAgent: string;
    }): Promise<void>;
    deleteClass(params: {
        classId: string;
        deletedBy: string;
        ipAddress: string;
        userAgent: string;
    }): Promise<void>;
    countTotal(): Promise<number>;
    getUniqueSessions(): Promise<string[]>;
}
export declare const classService: ClassService;
//# sourceMappingURL=class.service.d.ts.map