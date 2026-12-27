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
exports.reportService = exports.ReportService = void 0;
const ledger_repository_1 = require("../repositories/ledger.repository");
const receipt_repository_1 = require("../repositories/receipt.repository");
const audit_service_1 = require("./audit.service");
const programAccounts_service_1 = require("./programAccounts.service");
const ledgerRepo = new ledger_repository_1.LedgerRepository();
const receiptRepo = new receipt_repository_1.ReceiptRepository();
class ReportService {
    /**
     * Generates a daily financial summary by aggregating LedgerEntries.
     * All numbers are reconstructed from the immutable ledger — no shortcuts.
     */
    async getDailyReport(date, endDate) {
        const from = new Date(date);
        from.setHours(0, 0, 0, 0);
        const to = endDate ? new Date(endDate) : new Date(date);
        to.setHours(23, 59, 59, 999);
        const { Student } = await Promise.resolve().then(() => __importStar(require('../models/Student.model')));
        const { Enrollment } = await Promise.resolve().then(() => __importStar(require('../models/Enrollment.model')));
        const { LedgerEntry } = await Promise.resolve().then(() => __importStar(require('../models/LedgerEntry.model')));
        // Today's collections and activity
        const entriesToday = await ledgerRepo.findByDateRange(from, to);
        let totalCollected = 0;
        let totalConcessions = 0;
        let totalCancellations = 0;
        for (const entry of entriesToday) {
            if (entry.type === 'CREDIT' && entry.referenceType === 'PAYMENT') {
                totalCollected += entry.amount;
            }
            else if (entry.type === 'CREDIT' && entry.referenceType === 'CONCESSION') {
                totalConcessions += entry.amount;
            }
            else if (entry.type === 'DEBIT' && entry.referenceType === 'CANCELLATION') {
                totalCancellations += entry.amount;
            }
        }
        const netReceipts = totalCollected - totalCancellations;
        // All students who paid today
        const uniqueEnrollmentIds = [...new Set(entriesToday
                .filter(e => e.type === 'CREDIT' && e.referenceType === 'PAYMENT')
                .map(e => e.enrollmentId.toString()))];
        const studentActivity = await Promise.all(uniqueEnrollmentIds.map(async (eid) => {
            const enrollment = await Enrollment.findById(eid)
                .populate('studentId')
                .populate({ path: 'academicClassId', populate: { path: 'templateId', select: 'grade stream board' } });
            if (!enrollment)
                return null;
            const student = enrollment.studentId;
            // Total paid for THIS enrollment ever
            const allPayments = await LedgerEntry.aggregate([
                { $match: { enrollmentId: enrollment._id, type: 'CREDIT', referenceType: 'PAYMENT' } },
                { $group: { _id: null, total: { $sum: '$amount' } } }
            ]);
            const totalPaid = allPayments[0]?.total || 0;
            const remaining = Math.max(0, enrollment.netFee - totalPaid);
            // Amount paid TODAY
            const paidTodayRes = await LedgerEntry.aggregate([
                {
                    $match: {
                        enrollmentId: enrollment._id,
                        type: 'CREDIT',
                        referenceType: 'PAYMENT',
                        createdAt: { $gte: from, $lte: to }
                    }
                },
                { $group: { _id: null, total: { $sum: '$amount' } } }
            ]);
            const { Payment } = await Promise.resolve().then(() => __importStar(require('../models/Payment.model')));
            const paymentsToday = await Payment.find({
                enrollmentId: enrollment._id,
                isCancelled: false,
                createdAt: { $gte: from, $lte: to }
            }).populate('receivedBy');
            const collectedByNames = [...new Set(paymentsToday.map(p => p.receivedBy?.firstName || p.receivedBy?.name || 'Admin'))].join(', ');
            const paymentModes = [...new Set(paymentsToday.map(p => p.paymentMode))].join(', ');
            const acClass = enrollment.academicClassId;
            const template = acClass?.templateId;
            const enrollmentClass = template
                ? `${template.grade}${template.stream ? ' – ' + template.stream : ''}${template.board ? ` (${template.board})` : ''}`
                : 'N/A';
            return {
                name: `${student.firstName} ${student.lastName}`,
                admissionNumber: student.admissionNumber,
                enrollmentClass,
                isNew: student.createdAt >= from && student.createdAt <= to,
                paidToday: paidTodayRes[0]?.total || 0,
                totalPaidToDate: totalPaid,
                remainingBalance: remaining,
                collectedBy: collectedByNames || 'N/A',
                paymentMode: paymentModes || 'N/A'
            };
        }));
        const activeStudents = studentActivity.filter(s => s !== null);
        // Overall Finances (Only ongoing programs still included in active accounts)
        const { AcademicClass } = await Promise.resolve().then(() => __importStar(require('../models/AcademicClass.model')));
        const activeClasses = await AcademicClass.find({ isActive: true });
        const { summaryByClassId } = await (0, programAccounts_service_1.summarizeClassesAccounts)(activeClasses);
        let totalPaid = 0;
        let totalLeft = 0;
        for (const summary of summaryByClassId.values()) {
            if (!summary.includedInAccounts)
                continue;
            totalPaid += summary.totalCollected;
            totalLeft += summary.totalOutstanding;
        }
        totalPaid = Math.round(totalPaid * 100) / 100;
        totalLeft = Math.round(totalLeft * 100) / 100;
        const ncpShare = netReceipts * 0.35;
        return {
            date: endDate ? `${from.toISOString().split('T')[0]} to ${to.toISOString().split('T')[0]}` : (from.toISOString().split('T')[0] ?? date.toDateString()),
            totalCollected,
            totalConcessions,
            totalCancellations,
            netReceipts,
            ncpShare,
            entryCount: entriesToday.length,
            newAdmissions: {
                total: activeStudents.filter(s => s.isNew).length,
                students: activeStudents.filter(s => s.isNew).map(s => ({
                    name: s.name,
                    admissionNumber: s.admissionNumber,
                    enrollmentClass: s.enrollmentClass,
                    deposited: s.paidToday,
                    totalPaid: s.totalPaidToDate,
                    left: s.remainingBalance,
                    collectedBy: s.collectedBy,
                    paymentMode: s.paymentMode
                }))
            },
            existingStudentsActivity: activeStudents.filter(s => !s.isNew).map(s => ({
                name: s.name,
                admissionNumber: s.admissionNumber,
                enrollmentClass: s.enrollmentClass,
                deposited: s.paidToday,
                totalPaid: s.totalPaidToDate,
                left: s.remainingBalance,
                collectedBy: s.collectedBy,
                paymentMode: s.paymentMode
            })),
            overallFinances: {
                paid: totalPaid,
                left: totalLeft,
            },
        };
    }
    /**
     * Returns the full ledger for an enrollment for audit/display purposes.
     */
    async getEnrollmentLedger(enrollmentId) {
        return ledgerRepo.findByEnrollment(enrollmentId);
    }
    /**
     * Returns an array of date strings (YYYY-MM-DD) within the given year/month
     * that have at least one payment credit ledger entry.
     * Used by the frontend calendar datepicker to highlight active days.
     */
    async getPaymentDates(year, month) {
        const { LedgerEntry } = await Promise.resolve().then(() => __importStar(require('../models/LedgerEntry.model')));
        const from = new Date(year, month - 1, 1, 0, 0, 0, 0);
        const to = new Date(year, month, 0, 23, 59, 59, 999);
        const entries = await LedgerEntry.find({
            type: 'CREDIT',
            referenceType: 'PAYMENT',
            createdAt: { $gte: from, $lte: to },
        }).select('createdAt').lean();
        const dateSet = new Set();
        for (const entry of entries) {
            const d = entry.createdAt;
            dateSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
        }
        return Array.from(dateSet).sort();
    }
    /**
     * Fingerprint-based receipt print authorization.
     * Step 12 of the specification.
     */
    async authorizeReceiptPrint(params) {
        const receipt = await receiptRepo.findById(params.receiptId);
        if (!receipt)
            throw new Error('Receipt not found');
        if (receipt.isCancelled)
            throw new Error('Cannot reprint a cancelled receipt');
        // Validate fingerprint token (placeholder — integrate with actual fingerprint SDK)
        const isValid = await this.validateFingerprintToken(params.fingerprintToken, params.authorizedBy);
        if (!isValid) {
            throw new Error('Fingerprint verification failed. Authorization denied.');
        }
        // Atomically increment reprint count
        await receiptRepo.incrementReprintCount(params.receiptId);
        audit_service_1.auditService.logAsync({
            actorId: params.authorizedBy,
            action: 'RECEIPT_REPRINT_AUTHORIZED',
            entityType: 'RECEIPT',
            entityId: params.receiptId,
            before: { reprintCount: receipt.reprintCount },
            after: {
                reprintCount: receipt.reprintCount + 1,
                fingerprintToken: params.fingerprintToken,
                authorizedBy: params.authorizedBy,
            },
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
        });
        return { authorized: true, receipt };
    }
    /**
     * Validates a fingerprint session token or captured template.
     * For Mantra MFS100, the frontend captures a Base64 template.
     */
    async validateFingerprintToken(token, userId) {
        const { User } = await Promise.resolve().then(() => __importStar(require('../models/User.model')));
        const user = await User.findById(userId).select('+fingerprintKey');
        if (!user || !user.fingerprintKey)
            return false;
        // In a real Mantra 1:1 match, the hardware SDK usually does the comparison.
        // If the backend has to do it, we'd use a matching engine.
        // For now, we compare the key/token provided.
        return token === user.fingerprintKey;
    }
    async getDashboardOverview(today) {
        const { studentService } = await Promise.resolve().then(() => __importStar(require('./student.service')));
        const { classService } = await Promise.resolve().then(() => __importStar(require('./class.service')));
        const { enrollmentService } = await Promise.resolve().then(() => __importStar(require('./enrollment.service')));
        const [dailyReport, students, classes, enrollments] = await Promise.all([
            this.getDailyReport(today),
            studentService.countTotal(),
            classService.countTotal(),
            enrollmentService.countTotal(),
        ]);
        // Strip cumulative overallFinances from unrestricted dashboard overview endpoint
        const { overallFinances: _omittedOverallFinances, ...dailyForDashboard } = dailyReport;
        void _omittedOverallFinances;
        return {
            daily: dailyForDashboard,
            stats: {
                totalStudents: students,
                totalClasses: classes,
                totalEnrollments: enrollments,
            },
        };
    }
    /**
     * Eagle-Eye: institutional accounts overview grouped by class.
     * Excludes expired programs once cleared or closed with assigned settlement reasons.
     */
    async getEagleEye() {
        const { AcademicClass } = await Promise.resolve().then(() => __importStar(require('../models/AcademicClass.model')));
        const activeClasses = await AcademicClass.find({ isActive: true })
            .populate('templateId', 'grade stream board')
            .sort({ academicYear: -1, createdAt: -1 });
        const { summaryByClassId, financialsByClassId } = await (0, programAccounts_service_1.summarizeClassesAccounts)(activeClasses);
        const byClass = [];
        const closedExpiredPrograms = [];
        const allRows = [];
        let expiredPendingClearanceCount = 0;
        for (const acClass of activeClasses) {
            const classId = acClass._id.toString();
            const summary = summaryByClassId.get(classId);
            if (!summary)
                continue;
            const className = (0, programAccounts_service_1.formatClassDisplayName)(acClass);
            const academicYear = acClass.academicYear || 'Unknown Year';
            if (!summary.includedInAccounts) {
                closedExpiredPrograms.push({
                    classId,
                    className,
                    academicYear,
                    expiresAt: summary.expiresAt,
                    status: summary.status,
                    totalStudents: summary.totalStudents,
                    paidStudents: summary.paidStudents,
                    settledUnpaidStudents: summary.settledUnpaidStudents,
                    closedAt: summary.closedAt,
                    closureNote: summary.closureNote,
                    historicalCollected: summary.totalCollected,
                    historicalUnpaid: summary.totalOutstanding,
                });
                continue;
            }
            if (summary.status === 'EXPIRED_PENDING_CLEARANCE') {
                expiredPendingClearanceCount += 1;
            }
            const items = financialsByClassId.get(classId) ?? [];
            const pendingStudents = [];
            let groupEnrolled = 0;
            let groupTotalFees = 0;
            let groupCollected = 0;
            let groupOutstanding = 0;
            for (const item of items) {
                if (item.outstanding <= 0)
                    continue;
                const student = item.enrollment.studentId;
                if (!student)
                    continue;
                const row = {
                    enrollmentId: item.enrollment._id.toString(),
                    name: `${student.firstName} ${student.lastName}`.trim(),
                    admissionNumber: student.admissionNumber,
                    netFee: item.enrollment.netFee,
                    paid: item.paid,
                    outstanding: item.outstanding,
                    settlementReason: item.accountSettlement?.reason ?? null,
                };
                pendingStudents.push(row);
                allRows.push({ ...row, className, academicYear });
                groupEnrolled += 1;
                groupTotalFees += item.enrollment.netFee;
                groupCollected += item.paid;
                groupOutstanding += item.outstanding;
            }
            // Include classes that still have pending balances OR expired classes awaiting clearance
            if (pendingStudents.length === 0 && summary.status !== 'EXPIRED_PENDING_CLEARANCE') {
                continue;
            }
            pendingStudents.sort((a, b) => b.outstanding - a.outstanding);
            byClass.push({
                classId,
                className,
                academicYear,
                expiresAt: summary.expiresAt,
                accountStatus: summary.status,
                totalClassStudents: summary.totalStudents,
                clearedStudentsCount: summary.paidStudents,
                pendingStudentsCount: summary.unpaidStudents,
                unsettledStudentsCount: summary.unsettledStudents,
                settledUnpaidStudentsCount: summary.settledUnpaidStudents,
                classTotalNetFee: summary.totalNetFee,
                classTotalCollected: summary.totalCollected,
                inclusionReason: summary.inclusionReason,
                enrolled: groupEnrolled,
                totalFees: Math.round(groupTotalFees * 100) / 100,
                collected: Math.round(groupCollected * 100) / 100,
                outstanding: Math.round(groupOutstanding * 100) / 100,
                students: pendingStudents,
            });
        }
        byClass.sort((a, b) => {
            // Surface expired programs needing clearance first for visibility
            if (a.accountStatus === 'EXPIRED_PENDING_CLEARANCE' && b.accountStatus !== 'EXPIRED_PENDING_CLEARANCE') {
                return -1;
            }
            if (b.accountStatus === 'EXPIRED_PENDING_CLEARANCE' && a.accountStatus !== 'EXPIRED_PENDING_CLEARANCE') {
                return 1;
            }
            return a.className.localeCompare(b.className);
        });
        const institution = byClass.reduce((acc, g) => ({
            totalEnrolled: acc.totalEnrolled + g.enrolled,
            totalFees: Math.round((acc.totalFees + g.totalFees) * 100) / 100,
            totalCollected: Math.round((acc.totalCollected + g.collected) * 100) / 100,
            totalOutstanding: Math.round((acc.totalOutstanding + g.outstanding) * 100) / 100,
            expiredPendingClearanceCount,
            closedExpiredClassesCount: closedExpiredPrograms.length,
        }), {
            totalEnrolled: 0,
            totalFees: 0,
            totalCollected: 0,
            totalOutstanding: 0,
            expiredPendingClearanceCount,
            closedExpiredClassesCount: closedExpiredPrograms.length,
        });
        const atRisk = [...allRows]
            .filter((s) => s.outstanding > 0)
            .sort((a, b) => b.outstanding - a.outstanding)
            .slice(0, 10);
        const availableAcademicYears = [...new Set(byClass.map((g) => g.academicYear))].sort().reverse();
        return {
            generatedAt: new Date().toISOString(),
            availableAcademicYears,
            institution,
            byClass,
            closedExpiredPrograms,
            atRisk,
        };
    }
    async getTransactions(filters) {
        const { LedgerEntry } = await Promise.resolve().then(() => __importStar(require('../models/LedgerEntry.model')));
        const { Enrollment } = await Promise.resolve().then(() => __importStar(require('../models/Enrollment.model')));
        const { Student } = await Promise.resolve().then(() => __importStar(require('../models/Student.model')));
        const { User } = await Promise.resolve().then(() => __importStar(require('../models/User.model')));
        const { Payment } = await Promise.resolve().then(() => __importStar(require('../models/Payment.model')));
        const mongoose = await Promise.resolve().then(() => __importStar(require('mongoose')));
        const query = {};
        if (filters.startDate || filters.endDate) {
            query.createdAt = {};
            if (filters.startDate) {
                const start = new Date(filters.startDate);
                start.setHours(0, 0, 0, 0);
                query.createdAt.$gte = start;
            }
            if (filters.endDate) {
                const end = new Date(filters.endDate);
                end.setHours(23, 59, 59, 999);
                query.createdAt.$lte = end;
            }
        }
        if (filters.type) {
            query.type = filters.type;
        }
        if (filters.referenceType) {
            query.referenceType = filters.referenceType;
        }
        if (filters.createdBy) {
            if (mongoose.default.Types.ObjectId.isValid(filters.createdBy)) {
                query.createdBy = new mongoose.default.Types.ObjectId(filters.createdBy);
            }
            else {
                query.createdBy = filters.createdBy;
            }
        }
        const limit = filters.limit ? parseInt(filters.limit, 10) : 100;
        const skip = filters.skip ? parseInt(filters.skip, 10) : 0;
        const entries = await LedgerEntry.find(query)
            .sort({ createdAt: -1 })
            .populate({
            path: 'enrollmentId',
            populate: [
                { path: 'studentId', select: 'firstName lastName admissionNumber phone' },
                { path: 'academicClassId', populate: { path: 'templateId', select: 'grade stream board' }, select: 'templateId section academicYear' }
            ]
        })
            .populate('createdBy', 'firstName lastName name email')
            .lean();
        // Resolve Payment Modes for PAYMENT records
        const paymentIds = entries
            .filter((e) => e.referenceType === 'PAYMENT' && e.referenceId)
            .map((e) => e.referenceId);
        const paymentsList = await Payment.find({ _id: { $in: paymentIds } }).select('paymentMode').lean();
        const paymentModeMap = new Map();
        paymentsList.forEach((p) => {
            paymentModeMap.set(p._id.toString(), p.paymentMode);
        });
        let filteredEntries = entries.map((entry) => {
            const enrollment = entry.enrollmentId;
            const student = enrollment?.studentId;
            const cls = enrollment?.academicClassId;
            const template = cls?.templateId;
            const studentName = student ? `${student.firstName} ${student.lastName}` : 'N/A';
            const studentAdmNo = student?.admissionNumber || 'N/A';
            const className = template
                ? `Class ${template.grade}${template.stream ? ` – ${template.stream}` : ''}${template.board ? ` (${template.board})` : ''} — Sec ${cls.section}`
                : 'N/A';
            const paymentMode = entry.referenceType === 'PAYMENT' && entry.referenceId
                ? (paymentModeMap.get(entry.referenceId.toString()) || 'N/A')
                : 'N/A';
            return {
                _id: entry._id,
                enrollmentId: entry.enrollmentId?._id,
                studentId: student?._id,
                studentName,
                studentAdmissionNumber: studentAdmNo,
                studentPhone: student?.phone || 'N/A',
                className,
                academicYear: enrollment?.academicYear || 'N/A',
                type: entry.type,
                amount: entry.amount,
                referenceType: entry.referenceType,
                referenceId: entry.referenceId,
                paymentMode,
                description: entry.description,
                createdAt: entry.createdAt,
                createdBy: {
                    _id: entry.createdBy?._id,
                    name: entry.createdBy?.name || (entry.createdBy?.firstName
                        ? `${entry.createdBy.firstName} ${entry.createdBy.lastName || ''}`.trim()
                        : 'System'),
                    email: entry.createdBy?.email
                }
            };
        });
        if (filters.search) {
            const q = filters.search.toLowerCase();
            filteredEntries = filteredEntries.filter(entry => entry.studentName.toLowerCase().includes(q) ||
                entry.studentAdmissionNumber.toLowerCase().includes(q) ||
                (entry.description && entry.description.toLowerCase().includes(q)));
        }
        if (filters.academicYear) {
            filteredEntries = filteredEntries.filter(entry => entry.academicYear === filters.academicYear);
        }
        if (filters.paymentMode) {
            filteredEntries = filteredEntries.filter(entry => entry.paymentMode === filters.paymentMode);
        }
        const totalCredits = filteredEntries
            .filter(t => t.type === 'CREDIT' && t.referenceType !== 'CONCESSION')
            .reduce((sum, t) => sum + t.amount, 0);
        const totalDebits = filteredEntries
            .filter(t => t.type === 'DEBIT')
            .reduce((sum, t) => sum + t.amount, 0);
        const totalConcessions = filteredEntries
            .filter(t => t.referenceType === 'CONCESSION')
            .reduce((sum, t) => sum + t.amount, 0);
        const totalCount = filteredEntries.length;
        const paginated = filteredEntries.slice(skip, skip + limit);
        return {
            transactions: paginated,
            total: totalCount,
            stats: {
                totalCredits,
                totalDebits,
                totalConcessions,
                totalCount
            }
        };
    }
    /**
     * Get list of daily admissions only (without overall finances or other student activity)
     */
    async getDailyAdmissions(date, endDate) {
        const from = new Date(date);
        from.setHours(0, 0, 0, 0);
        const to = endDate ? new Date(endDate) : new Date(date);
        to.setHours(23, 59, 59, 999);
        const { Student } = await Promise.resolve().then(() => __importStar(require('../models/Student.model')));
        const { Enrollment } = await Promise.resolve().then(() => __importStar(require('../models/Enrollment.model')));
        const { LedgerEntry } = await Promise.resolve().then(() => __importStar(require('../models/LedgerEntry.model')));
        // Find all students created in this date range
        const students = await Student.find({
            createdAt: { $gte: from, $lte: to }
        }).lean();
        const studentData = await Promise.all(students.map(async (student) => {
            // Find enrollment for this student
            const enrollment = await Enrollment.findOne({ studentId: student._id })
                .populate({ path: 'academicClassId', populate: { path: 'templateId', select: 'grade stream board' } })
                .lean();
            if (!enrollment)
                return null;
            // Total paid for THIS enrollment ever
            const allPayments = await LedgerEntry.aggregate([
                { $match: { enrollmentId: enrollment._id, type: 'CREDIT', referenceType: 'PAYMENT' } },
                { $group: { _id: null, total: { $sum: '$amount' } } }
            ]);
            const totalPaid = allPayments[0]?.total || 0;
            const remaining = Math.max(0, enrollment.netFee - totalPaid);
            // Amount paid TODAY/range
            const paidTodayRes = await LedgerEntry.aggregate([
                {
                    $match: {
                        enrollmentId: enrollment._id,
                        type: 'CREDIT',
                        referenceType: 'PAYMENT',
                        createdAt: { $gte: from, $lte: to }
                    }
                },
                { $group: { _id: null, total: { $sum: '$amount' } } }
            ]);
            const { Payment } = await Promise.resolve().then(() => __importStar(require('../models/Payment.model')));
            const paymentsToday = await Payment.find({
                enrollmentId: enrollment._id,
                isCancelled: false,
                createdAt: { $gte: from, $lte: to }
            }).populate('receivedBy');
            const collectedByNames = [...new Set(paymentsToday.map(p => p.receivedBy?.firstName || p.receivedBy?.name || 'Admin'))].join(', ');
            const paymentModes = [...new Set(paymentsToday.map(p => p.paymentMode))].join(', ');
            const acClass = enrollment.academicClassId;
            const template = acClass?.templateId;
            const enrollmentClass = template
                ? `${template.grade}${template.stream ? ' – ' + template.stream : ''}${template.board ? ` (${template.board})` : ''}`
                : 'N/A';
            return {
                name: `${student.firstName} ${student.lastName}`,
                admissionNumber: student.admissionNumber,
                enrollmentClass,
                deposited: paidTodayRes[0]?.total || 0,
                totalPaid: totalPaid,
                left: remaining,
                collectedBy: collectedByNames || 'N/A',
                paymentMode: paymentModes || 'N/A'
            };
        }));
        const filteredStudents = studentData.filter(s => s !== null);
        return {
            date: endDate ? `${from.toISOString().split('T')[0]} to ${to.toISOString().split('T')[0]}` : (from.toISOString().split('T')[0] ?? date.toDateString()),
            total: filteredStudents.length,
            students: filteredStudents
        };
    }
}
exports.ReportService = ReportService;
exports.reportService = new ReportService();
//# sourceMappingURL=report.service.js.map