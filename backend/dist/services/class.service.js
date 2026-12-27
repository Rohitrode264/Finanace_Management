"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.classService = exports.ClassService = void 0;
const mongoose_1 = __importStar(require("mongoose"));
const AcademicClass_model_1 = require("../models/AcademicClass.model");
const ClassTemplate_model_1 = require("../models/ClassTemplate.model");
const Enrollment_model_1 = require("../models/Enrollment.model");
const audit_service_1 = require("./audit.service");
const programAccounts_service_1 = require("./programAccounts.service");
class ClassService {
    async createTemplate(params) {
        const template = await ClassTemplate_model_1.ClassTemplate.create({
            grade: params.grade.toUpperCase().trim(),
            stream: params.stream?.toUpperCase().trim() ?? null,
            board: params.board,
            createdBy: new mongoose_1.Types.ObjectId(params.createdBy),
        });
        return template;
    }
    async createAcademicClass(params) {
        const template = await ClassTemplate_model_1.ClassTemplate.findById(params.templateId);
        if (!template)
            throw new Error('ClassTemplate not found');
        const normalizedExpiry = (0, programAccounts_service_1.parseEndOfDayDate)(params.expiresAt);
        const academicClass = await AcademicClass_model_1.AcademicClass.create({
            templateId: new mongoose_1.Types.ObjectId(params.templateId),
            academicYear: params.academicYear.trim(),
            section: params.section.toUpperCase().trim(),
            totalFee: params.totalFee,
            installmentPlan: params.installmentPlan,
            expiresAt: normalizedExpiry,
            accountsClosure: null,
            isActive: true,
            createdBy: new mongoose_1.Types.ObjectId(params.createdBy),
        });
        audit_service_1.auditService.logAsync({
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
        return academicClass;
    }
    async listTemplates() {
        return ClassTemplate_model_1.ClassTemplate.find().sort({ grade: 1, stream: 1 });
    }
    async findClassesByYear(academicYear) {
        const filter = { isActive: true };
        if (academicYear && academicYear !== 'ALL') {
            filter.academicYear = academicYear;
        }
        const classes = (await AcademicClass_model_1.AcademicClass.find(filter)
            .populate('templateId', 'grade stream board')
            .sort({ academicYear: -1, createdAt: -1 }));
        const { summaryByClassId } = await (0, programAccounts_service_1.summarizeClassesAccounts)(classes);
        return classes.map((cls) => ({
            ...cls.toObject(),
            _id: cls._id,
            templateId: cls.templateId,
            academicYear: cls.academicYear,
            section: cls.section,
            totalFee: cls.totalFee,
            installmentPlan: cls.installmentPlan,
            expiresAt: cls.expiresAt ?? null,
            accountsClosure: cls.accountsClosure ?? null,
            isActive: cls.isActive,
            accountSummary: (0, programAccounts_service_1.toPublicProgramAccountSummary)(summaryByClassId.get(cls._id.toString())),
        }));
    }
    async findById(id) {
        const cls = (await AcademicClass_model_1.AcademicClass.findById(id).populate('templateId'));
        if (!cls)
            return null;
        const { summaryByClassId } = await (0, programAccounts_service_1.summarizeClassesAccounts)([cls]);
        return {
            ...cls.toObject(),
            _id: cls._id,
            templateId: cls.templateId,
            academicYear: cls.academicYear,
            section: cls.section,
            totalFee: cls.totalFee,
            installmentPlan: cls.installmentPlan,
            expiresAt: cls.expiresAt ?? null,
            accountsClosure: cls.accountsClosure ?? null,
            isActive: cls.isActive,
            accountSummary: (0, programAccounts_service_1.toPublicProgramAccountSummary)(summaryByClassId.get(cls._id.toString())),
        };
    }
    async updateExpirationDate(params) {
        const cls = await AcademicClass_model_1.AcademicClass.findById(params.classId);
        if (!cls)
            throw new Error('AcademicClass not found');
        const normalizedExpiry = (0, programAccounts_service_1.parseEndOfDayDate)(params.expiresAt);
        const before = {
            expiresAt: cls.expiresAt ?? null,
            accountsClosure: cls.accountsClosure ?? null,
        };
        // If extending program back into active date range, clear closed session marker cleanly
        const stillExpired = (0, programAccounts_service_1.isProgramExpired)(normalizedExpiry);
        const updateSet = { expiresAt: normalizedExpiry };
        if (!stillExpired) {
            updateSet.accountsClosure = null;
        }
        await AcademicClass_model_1.AcademicClass.findByIdAndUpdate(params.classId, { $set: updateSet });
        audit_service_1.auditService.logAsync({
            actorId: params.updatedBy,
            action: 'CLASS_UPDATED',
            entityType: 'CLASS',
            entityId: params.classId,
            before,
            after: updateSet,
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
        });
        return (await this.findById(params.classId));
    }
    async getSettlementPreview(classId) {
        const cls = (await AcademicClass_model_1.AcademicClass.findById(classId).populate('templateId'));
        if (!cls)
            throw new Error('AcademicClass not found');
        const { summaryByClassId, financialsByClassId } = await (0, programAccounts_service_1.summarizeClassesAccounts)([cls]);
        const summary = summaryByClassId.get(cls._id.toString());
        const items = financialsByClassId.get(cls._id.toString()) ?? [];
        const unpaidStudents = items
            .filter((item) => item.outstanding > 0)
            .map((item) => {
            const student = item.enrollment.studentId;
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
            className: (0, programAccounts_service_1.formatClassDisplayName)(cls),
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
    async settleRemainingAccounts(params) {
        const cls = (await AcademicClass_model_1.AcademicClass.findById(params.classId).populate('templateId'));
        if (!cls)
            throw new Error('AcademicClass not found');
        if (!cls.expiresAt) {
            throw new Error('Set an expiration date on this program before closing its accounts.');
        }
        if (!(0, programAccounts_service_1.isProgramExpired)(cls.expiresAt)) {
            throw new Error(`Program expires after ${(0, programAccounts_service_1.formatShortDateLabel)(cls.expiresAt)}. Remaining fee settlement is available after expiration.`);
        }
        const { financialsByClassId } = await (0, programAccounts_service_1.summarizeClassesAccounts)([cls]);
        const classItems = financialsByClassId.get(cls._id.toString()) ?? [];
        const unpaidItems = classItems.filter((item) => item.outstanding > 0);
        if (unpaidItems.length === 0) {
            throw new Error('All student fees in this program are already cleared.');
        }
        const reasonByEnrollmentId = new Map();
        for (const row of params.settlements ?? []) {
            if (row.enrollmentId && row.reason?.trim()) {
                reasonByEnrollmentId.set(row.enrollmentId, row.reason.trim());
            }
        }
        const trimmedDefault = params.defaultReason?.trim() ?? '';
        const updates = [];
        for (const item of unpaidItems) {
            const eid = item.enrollment._id.toString();
            const assignedReason = reasonByEnrollmentId.get(eid) ||
                item.accountSettlement?.reason?.trim() ||
                trimmedDefault;
            if (!assignedReason || assignedReason.length < 3) {
                throw new Error('A settlement reason (at least 3 characters) is required for every remaining unpaid student.');
            }
            updates.push({
                enrollmentId: item.enrollment._id,
                reason: assignedReason,
                outstanding: item.outstanding,
            });
        }
        const now = new Date();
        const actorObjectId = new mongoose_1.Types.ObjectId(params.settledBy);
        const session = await mongoose_1.default.startSession();
        session.startTransaction();
        try {
            for (const u of updates) {
                await Enrollment_model_1.Enrollment.findByIdAndUpdate(u.enrollmentId, {
                    $set: {
                        accountSettlement: {
                            reason: u.reason,
                            unpaidAmountAtSettlement: u.outstanding,
                            settledAt: now,
                            settledBy: actorObjectId,
                        },
                    },
                }, { session });
            }
            await AcademicClass_model_1.AcademicClass.findByIdAndUpdate(params.classId, {
                $set: {
                    accountsClosure: {
                        closedAt: now,
                        closedBy: actorObjectId,
                        note: params.closureNote?.trim() ||
                            `Settled ${updates.length} remaining unpaid student(s) on expiry`,
                    },
                },
            }, { session });
            await session.commitTransaction();
        }
        catch (err) {
            await session.abortTransaction();
            throw err;
        }
        finally {
            session.endSession();
        }
        audit_service_1.auditService.logAsync({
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
        return (await this.findById(params.classId));
    }
    async reopenClassAccounts(params) {
        const cls = await AcademicClass_model_1.AcademicClass.findById(params.classId);
        if (!cls)
            throw new Error('AcademicClass not found');
        const session = await mongoose_1.default.startSession();
        session.startTransaction();
        try {
            await Enrollment_model_1.Enrollment.updateMany({ academicClassId: cls._id, accountSettlement: { $ne: null } }, { $set: { accountSettlement: null } }, { session });
            await AcademicClass_model_1.AcademicClass.findByIdAndUpdate(params.classId, { $set: { accountsClosure: null } }, { session });
            await session.commitTransaction();
        }
        catch (err) {
            await session.abortTransaction();
            throw err;
        }
        finally {
            session.endSession();
        }
        audit_service_1.auditService.logAsync({
            actorId: params.updatedBy,
            action: 'CLASS_UPDATED',
            entityType: 'CLASS',
            entityId: params.classId,
            before: { accountsClosure: cls.accountsClosure ?? null },
            after: { event: 'PROGRAM_ACCOUNTS_REOPENED' },
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
        });
        return (await this.findById(params.classId));
    }
    async deactivateClass(params) {
        const cls = await AcademicClass_model_1.AcademicClass.findById(params.classId);
        if (!cls)
            throw new Error('AcademicClass not found');
        await AcademicClass_model_1.AcademicClass.findByIdAndUpdate(params.classId, { $set: { isActive: false } });
        audit_service_1.auditService.logAsync({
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
    async deleteClass(params) {
        const cls = await AcademicClass_model_1.AcademicClass.findById(params.classId);
        if (!cls)
            throw new Error('AcademicClass not found');
        // Safety check: Ensure no active or completed enrollments are attached to this class
        const enrollmentCount = await Enrollment_model_1.Enrollment.countDocuments({ academicClassId: params.classId });
        if (enrollmentCount > 0) {
            throw new Error(`Cannot delete class. There are ${enrollmentCount} enrollments associated with it.`);
        }
        await AcademicClass_model_1.AcademicClass.findByIdAndDelete(params.classId);
        audit_service_1.auditService.logAsync({
            actorId: params.deletedBy,
            action: 'CLASS_DELETED',
            entityType: 'CLASS',
            entityId: params.classId,
            before: cls.toObject(),
            after: null,
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
        });
    }
    async countTotal() {
        return AcademicClass_model_1.AcademicClass.countDocuments({ isActive: true });
    }
    async getUniqueSessions() {
        const years = await AcademicClass_model_1.AcademicClass.distinct('academicYear', { isActive: true });
        return years.sort().reverse(); // Show latest sessions first
    }
}
exports.ClassService = ClassService;
exports.classService = new ClassService();
//# sourceMappingURL=class.service.js.map