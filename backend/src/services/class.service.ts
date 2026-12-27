import mongoose, { Types } from 'mongoose';
import { AcademicClass, IAcademicClass } from '../models/AcademicClass.model';
import { ClassTemplate, IClassTemplate } from '../models/ClassTemplate.model';
import { Enrollment } from '../models/Enrollment.model';
import { auditService } from './audit.service';
import {
    formatClassDisplayName,
    formatShortDateLabel,
    isProgramExpired,
    parseEndOfDayDate,
    PublicProgramAccountSummary,
    summarizeClassesAccounts,
    toPublicProgramAccountSummary,
} from './programAccounts.service';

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

export class ClassService {
    async createTemplate(params: {
        grade: string;
        stream?: string | null;
        board: IClassTemplate['board'];
        createdBy: string;
    }): Promise<IClassTemplate> {
        const template = await ClassTemplate.create({
            grade: params.grade.toUpperCase().trim(),
            stream: params.stream?.toUpperCase().trim() ?? null,
            board: params.board,
            createdBy: new Types.ObjectId(params.createdBy),
        });
        return template as IClassTemplate;
    }

    async createAcademicClass(params: {
        templateId: string;
        academicYear: string;
        section: string;
        totalFee: number;
        installmentPlan: IAcademicClass['installmentPlan'];
        expiresAt: Date;
        createdBy: string;
        ipAddress: string;
        userAgent: string;
    }): Promise<IAcademicClass> {
        const template = await ClassTemplate.findById(params.templateId);
        if (!template) throw new Error('ClassTemplate not found');

        const normalizedExpiry = parseEndOfDayDate(params.expiresAt);

        const academicClass = await AcademicClass.create({
            templateId: new Types.ObjectId(params.templateId),
            academicYear: params.academicYear.trim(),
            section: params.section.toUpperCase().trim(),
            totalFee: params.totalFee,
            installmentPlan: params.installmentPlan,
            expiresAt: normalizedExpiry,
            accountsClosure: null,
            isActive: true,
            createdBy: new Types.ObjectId(params.createdBy),
        });

        auditService.logAsync({
            actorId: params.createdBy,
            action: 'CLASS_CREATED',
            entityType: 'CLASS',
            entityId: academicClass._id.toString(),
            before: null,
            after: {
                academicYear: params.academicYear,
                section: params.section,
                totalFee: params.totalFee,
                expiresAt: normalizedExpiry,
            },
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
        });

        return academicClass as IAcademicClass;
    }

    async listTemplates(): Promise<IClassTemplate[]> {
        return ClassTemplate.find().sort({ grade: 1, stream: 1 }) as unknown as Promise<IClassTemplate[]>;
    }

    async findClassesByYear(academicYear: string): Promise<EnrichedAcademicClass[]> {
        const filter: Record<string, unknown> = { isActive: true };
        if (academicYear && academicYear !== 'ALL') {
            filter.academicYear = academicYear;
        }

        const classes = (await AcademicClass.find(filter)
            .populate('templateId', 'grade stream board')
            .sort({ academicYear: -1, createdAt: -1 })) as unknown as IAcademicClass[];

        const { summaryByClassId } = await summarizeClassesAccounts(classes);

        return classes.map((cls) => ({
            ...(cls.toObject() as unknown as Record<string, unknown>),
            _id: cls._id,
            templateId: cls.templateId,
            academicYear: cls.academicYear,
            section: cls.section,
            totalFee: cls.totalFee,
            installmentPlan: cls.installmentPlan,
            expiresAt: cls.expiresAt ?? null,
            accountsClosure: cls.accountsClosure ?? null,
            isActive: cls.isActive,
            accountSummary: toPublicProgramAccountSummary(summaryByClassId.get(cls._id.toString())!),
        }));
    }

    async findById(id: string): Promise<EnrichedAcademicClass | null> {
        const cls = (await AcademicClass.findById(id).populate('templateId')) as unknown as IAcademicClass | null;
        if (!cls) return null;

        const { summaryByClassId } = await summarizeClassesAccounts([cls]);
        return {
            ...(cls.toObject() as unknown as Record<string, unknown>),
            _id: cls._id,
            templateId: cls.templateId,
            academicYear: cls.academicYear,
            section: cls.section,
            totalFee: cls.totalFee,
            installmentPlan: cls.installmentPlan,
            expiresAt: cls.expiresAt ?? null,
            accountsClosure: cls.accountsClosure ?? null,
            isActive: cls.isActive,
            accountSummary: toPublicProgramAccountSummary(summaryByClassId.get(cls._id.toString())!),
        };
    }

    async updateExpirationDate(params: {
        classId: string;
        expiresAt: Date;
        updatedBy: string;
        ipAddress: string;
        userAgent: string;
    }): Promise<EnrichedAcademicClass> {
        const cls = await AcademicClass.findById(params.classId);
        if (!cls) throw new Error('AcademicClass not found');

        const normalizedExpiry = parseEndOfDayDate(params.expiresAt);
        const before = {
            expiresAt: cls.expiresAt ?? null,
            accountsClosure: cls.accountsClosure ?? null,
        };

        // If extending program back into active date range, clear closed session marker cleanly
        const stillExpired = isProgramExpired(normalizedExpiry);
        const updateSet: Record<string, unknown> = { expiresAt: normalizedExpiry };
        if (!stillExpired) {
            updateSet.accountsClosure = null;
        }

        await AcademicClass.findByIdAndUpdate(params.classId, { $set: updateSet });

        auditService.logAsync({
            actorId: params.updatedBy,
            action: 'CLASS_UPDATED',
            entityType: 'CLASS',
            entityId: params.classId,
            before,
            after: updateSet,
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
        });

        return (await this.findById(params.classId))!;
    }

    async getSettlementPreview(classId: string) {
        const cls = (await AcademicClass.findById(classId).populate('templateId')) as unknown as IAcademicClass | null;
        if (!cls) throw new Error('AcademicClass not found');

        const { summaryByClassId, financialsByClassId } = await summarizeClassesAccounts([cls]);
        const summary = summaryByClassId.get(cls._id.toString())!;
        const items = financialsByClassId.get(cls._id.toString()) ?? [];

        const unpaidStudents = items
            .filter((item) => item.outstanding > 0)
            .map((item) => {
                const student = item.enrollment.studentId as unknown as {
                    _id?: Types.ObjectId;
                    firstName?: string;
                    lastName?: string;
                    admissionNumber?: string;
                    phone?: string;
                    status?: string;
                } | null;

                return {
                    enrollmentId: item.enrollment._id.toString(),
                    studentId: student?._id?.toString() ?? '',
                    name: student
                        ? `${student.firstName ?? ''} ${student.lastName ?? ''}`.trim()
                        : 'Unknown Student',
                    admissionNumber: student?.admissionNumber ?? '—',
                    phone: student?.phone ?? '—',
                    studentStatus: student?.status ?? 'ACTIVE',
                    netFee: item.enrollment.netFee,
                    paid: item.paid,
                    outstanding: item.outstanding,
                    accountSettlement: item.accountSettlement
                        ? {
                              reason: item.accountSettlement.reason,
                              unpaidAmountAtSettlement: item.accountSettlement.unpaidAmountAtSettlement,
                              settledAt: item.accountSettlement.settledAt,
                          }
                        : null,
                };
            })
            .sort((a, b) => b.outstanding - a.outstanding);

        return {
            classId: cls._id.toString(),
            className: formatClassDisplayName(cls as unknown as Parameters<typeof formatClassDisplayName>[0]),
            academicYear: cls.academicYear,
            section: cls.section,
            summary,
            unpaidStudents,
        };
    }

    /**
     * Assigns account-closure reasons to remaining unpaid students in an expired program
     * so the expired session is removed from active accounts without settling student fee balances.
     */
    async settleRemainingAccounts(params: {
        classId: string;
        settlements?: Array<{ enrollmentId: string; reason: string }>;
        defaultReason?: string;
        closureNote?: string;
        settledBy: string;
        ipAddress: string;
        userAgent: string;
    }): Promise<EnrichedAcademicClass> {
        const cls = (await AcademicClass.findById(params.classId).populate('templateId')) as unknown as IAcademicClass | null;
        if (!cls) throw new Error('AcademicClass not found');

        if (!cls.expiresAt) {
            throw new Error('Set an expiration date on this program before closing its accounts.');
        }
        if (!isProgramExpired(cls.expiresAt)) {
            throw new Error(
                `Program expires after ${formatShortDateLabel(cls.expiresAt)}. Remaining fee settlement is available after expiration.`
            );
        }

        const { financialsByClassId } = await summarizeClassesAccounts([cls]);
        const classItems = financialsByClassId.get(cls._id.toString()) ?? [];
        const unpaidItems = classItems.filter((item) => item.outstanding > 0);

        if (unpaidItems.length === 0) {
            throw new Error('All student fees in this program are already cleared.');
        }

        const reasonByEnrollmentId = new Map<string, string>();
        for (const row of params.settlements ?? []) {
            if (row.enrollmentId && row.reason?.trim()) {
                reasonByEnrollmentId.set(row.enrollmentId, row.reason.trim());
            }
        }
        const trimmedDefault = params.defaultReason?.trim() ?? '';

        const updates: Array<{
            enrollmentId: Types.ObjectId;
            reason: string;
            outstanding: number;
        }> = [];

        for (const item of unpaidItems) {
            const eid = item.enrollment._id.toString();
            const assignedReason =
                reasonByEnrollmentId.get(eid) ||
                item.accountSettlement?.reason?.trim() ||
                trimmedDefault;

            if (!assignedReason || assignedReason.length < 3) {
                throw new Error(
                    'A settlement reason (at least 3 characters) is required for every remaining unpaid student.'
                );
            }

            updates.push({
                enrollmentId: item.enrollment._id,
                reason: assignedReason,
                outstanding: item.outstanding,
            });
        }

        const now = new Date();
        const actorObjectId = new Types.ObjectId(params.settledBy);
        const session = await mongoose.startSession();
        session.startTransaction();

        try {
            for (const u of updates) {
                await Enrollment.findByIdAndUpdate(
                    u.enrollmentId,
                    {
                        $set: {
                            accountSettlement: {
                                reason: u.reason,
                                unpaidAmountAtSettlement: u.outstanding,
                                settledAt: now,
                                settledBy: actorObjectId,
                            },
                        },
                    },
                    { session }
                );
            }

            await AcademicClass.findByIdAndUpdate(
                params.classId,
                {
                    $set: {
                        accountsClosure: {
                            closedAt: now,
                            closedBy: actorObjectId,
                            note:
                                params.closureNote?.trim() ||
                                `Settled ${updates.length} remaining unpaid student(s) on expiry`,
                        },
                    },
                },
                { session }
            );

            await session.commitTransaction();
        } catch (err) {
            await session.abortTransaction();
            throw err;
        } finally {
            session.endSession();
        }

        auditService.logAsync({
            actorId: params.settledBy,
            action: 'CLASS_UPDATED',
            entityType: 'CLASS',
            entityId: params.classId,
            before: { accountsClosure: cls.accountsClosure ?? null },
            after: {
                event: 'PROGRAM_ACCOUNTS_SETTLED',
                settledStudentCount: updates.length,
                totalUnpaidSettledAmount: updates.reduce((s, u) => s + u.outstanding, 0),
                closureNote: params.closureNote?.trim() || null,
            },
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
        });

        return (await this.findById(params.classId))!;
    }

    async reopenClassAccounts(params: {
        classId: string;
        updatedBy: string;
        ipAddress: string;
        userAgent: string;
    }): Promise<EnrichedAcademicClass> {
        const cls = await AcademicClass.findById(params.classId);
        if (!cls) throw new Error('AcademicClass not found');

        const session = await mongoose.startSession();
        session.startTransaction();

        try {
            await Enrollment.updateMany(
                { academicClassId: cls._id, accountSettlement: { $ne: null } },
                { $set: { accountSettlement: null } },
                { session }
            );
            await AcademicClass.findByIdAndUpdate(
                params.classId,
                { $set: { accountsClosure: null } },
                { session }
            );
            await session.commitTransaction();
        } catch (err) {
            await session.abortTransaction();
            throw err;
        } finally {
            session.endSession();
        }

        auditService.logAsync({
            actorId: params.updatedBy,
            action: 'CLASS_UPDATED',
            entityType: 'CLASS',
            entityId: params.classId,
            before: { accountsClosure: cls.accountsClosure ?? null },
            after: { event: 'PROGRAM_ACCOUNTS_REOPENED' },
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
        });

        return (await this.findById(params.classId))!;
    }

    async deactivateClass(params: {
        classId: string;
        updatedBy: string;
        ipAddress: string;
        userAgent: string;
    }): Promise<void> {
        const cls = await AcademicClass.findById(params.classId);
        if (!cls) throw new Error('AcademicClass not found');

        await AcademicClass.findByIdAndUpdate(params.classId, { $set: { isActive: false } });

        auditService.logAsync({
            actorId: params.updatedBy,
            action: 'CLASS_UPDATED',
            entityType: 'CLASS',
            entityId: params.classId,
            before: { isActive: true },
            after: { isActive: false },
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
        });
    }

    async deleteClass(params: {
        classId: string;
        deletedBy: string;
        ipAddress: string;
        userAgent: string;
    }): Promise<void> {
        const cls = await AcademicClass.findById(params.classId);
        if (!cls) throw new Error('AcademicClass not found');

        // Safety check: Ensure no active or completed enrollments are attached to this class
        const enrollmentCount = await Enrollment.countDocuments({ academicClassId: params.classId });
        if (enrollmentCount > 0) {
            throw new Error(`Cannot delete class. There are ${enrollmentCount} enrollments associated with it.`);
        }

        await AcademicClass.findByIdAndDelete(params.classId);

        auditService.logAsync({
            actorId: params.deletedBy,
            action: 'CLASS_DELETED',
            entityType: 'CLASS',
            entityId: params.classId,
            before: cls.toObject() as unknown as Record<string, unknown>,
            after: null,
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
        });
    }

    async countTotal(): Promise<number> {
        return AcademicClass.countDocuments({ isActive: true });
    }

    async getUniqueSessions(): Promise<string[]> {
        const years = await AcademicClass.distinct('academicYear', { isActive: true });
        return years.sort().reverse(); // Show latest sessions first
    }
}

export const classService = new ClassService();
