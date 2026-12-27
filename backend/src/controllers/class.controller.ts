import { Request, Response } from 'express';
import { z } from 'zod';
import { classService } from '../services/class.service';
import { auditService } from '../services/audit.service';
import { parseEndOfDayDate } from '../services/programAccounts.service';
import { sendError, sendSuccess } from '../utils/apiResponse';

const createTemplateSchema = z.object({
    grade: z.string().min(1).max(10),
    stream: z.string().max(20).nullable().optional(),
    board: z.enum(['CBSE', 'ICSE', 'STATE', 'IB', 'OTHER']),
});

const installmentSchema = z.object({
    installmentNo: z.number().int().positive(),
    dueDate: z.string().transform((s) => new Date(s)),
    amount: z.number().positive(),
});

const createClassSchema = z.object({
    templateId: z.string().length(24),
    academicYear: z.string().regex(/^\d{4}-\d{2,4}$/, 'Format: YYYY-YY or YYYY-YYYY'),
    section: z.string().min(1).max(5),
    totalFee: z.number().positive(),
    installmentPlan: z.array(installmentSchema).min(1),
    expiresAt: z
        .string()
        .min(1, 'Expiration date is required')
        .transform((s) => parseEndOfDayDate(s)),
});

const updateExpirationSchema = z.object({
    expiresAt: z
        .string()
        .min(1, 'Expiration date is required')
        .transform((s) => parseEndOfDayDate(s)),
});

const settleAccountsSchema = z.object({
    settlements: z
        .array(
            z.object({
                enrollmentId: z.string().length(24),
                reason: z.string().trim().min(3, 'Reason must be at least 3 characters').max(500),
            })
        )
        .optional(),
    defaultReason: z.string().trim().max(500).optional(),
    closureNote: z.string().trim().max(500).optional(),
});

export class ClassController {
    async listTemplates(_req: Request, res: Response): Promise<void> {
        try {
            const templates = await classService.listTemplates();
            sendSuccess(res, templates);
        } catch {
            sendError(res, 'Failed to fetch templates', 500);
        }
    }

    async createTemplate(req: Request, res: Response): Promise<void> {
        const parsed = createTemplateSchema.safeParse(req.body);
        if (!parsed.success) {
            sendError(res, 'Validation failed', 422, 'VALIDATION_ERROR', parsed.error.format());
            return;
        }
        try {
            const template = await classService.createTemplate({
                ...parsed.data,
                createdBy: req.user!.userId,
            });
            sendSuccess(res, template, 201);
        } catch (err) {
            sendError(res, err instanceof Error ? err.message : 'Failed', 400);
        }
    }

    async createClass(req: Request, res: Response): Promise<void> {
        const parsed = createClassSchema.safeParse(req.body);
        if (!parsed.success) {
            sendError(res, 'Validation failed', 422, 'VALIDATION_ERROR', parsed.error.format());
            return;
        }
        try {
            const meta = auditService.extractRequestMeta(req);
            const cls = await classService.createAcademicClass({
                ...parsed.data,
                createdBy: req.user!.userId,
                ...meta,
            });
            sendSuccess(res, cls, 201);
        } catch (err) {
            sendError(res, err instanceof Error ? err.message : 'Failed', 400);
        }
    }

    async getClassesByYear(req: Request, res: Response): Promise<void> {
        const { year } = req.query as { year?: string };
        if (!year) {
            sendError(res, 'academicYear query param required', 400);
            return;
        }
        try {
            const classes = await classService.findClassesByYear(year);
            sendSuccess(res, classes);
        } catch {
            sendError(res, 'Failed to fetch classes', 500);
        }
    }

    async getClass(req: Request, res: Response): Promise<void> {
        try {
            const cls = await classService.findById(req.params['id']!);
            if (!cls) {
                sendError(res, 'Class not found', 404);
                return;
            }
            sendSuccess(res, cls);
        } catch {
            sendError(res, 'Failed to fetch class', 500);
        }
    }

    async updateExpiration(req: Request, res: Response): Promise<void> {
        const parsed = updateExpirationSchema.safeParse(req.body);
        if (!parsed.success) {
            sendError(res, 'Validation failed', 422, 'VALIDATION_ERROR', parsed.error.format());
            return;
        }
        try {
            const meta = auditService.extractRequestMeta(req);
            const updated = await classService.updateExpirationDate({
                classId: req.params['id']!,
                expiresAt: parsed.data.expiresAt,
                updatedBy: req.user!.userId,
                ...meta,
            });
            sendSuccess(res, updated, 200, 'Program expiration date updated');
        } catch (err) {
            sendError(res, err instanceof Error ? err.message : 'Failed to update expiration date', 400);
        }
    }

    async getSettlementPreview(req: Request, res: Response): Promise<void> {
        try {
            const preview = await classService.getSettlementPreview(req.params['id']!);
            sendSuccess(res, preview);
        } catch (err) {
            sendError(res, err instanceof Error ? err.message : 'Failed to load settlement preview', 400);
        }
    }

    async settleAccounts(req: Request, res: Response): Promise<void> {
        const parsed = settleAccountsSchema.safeParse(req.body);
        if (!parsed.success) {
            sendError(res, 'Validation failed', 422, 'VALIDATION_ERROR', parsed.error.format());
            return;
        }
        try {
            const meta = auditService.extractRequestMeta(req);
            const updated = await classService.settleRemainingAccounts({
                classId: req.params['id']!,
                settlements: parsed.data.settlements,
                defaultReason: parsed.data.defaultReason,
                closureNote: parsed.data.closureNote,
                settledBy: req.user!.userId,
                ...meta,
            });
            sendSuccess(
                res,
                updated,
                200,
                'Remaining students settled with reason; expired session closed from active accounts.'
            );
        } catch (err) {
            sendError(res, err instanceof Error ? err.message : 'Failed to settle program accounts', 400);
        }
    }

    async reopenAccounts(req: Request, res: Response): Promise<void> {
        try {
            const meta = auditService.extractRequestMeta(req);
            const updated = await classService.reopenClassAccounts({
                classId: req.params['id']!,
                updatedBy: req.user!.userId,
                ...meta,
            });
            sendSuccess(res, updated, 200, 'Program accounts reopened for pending clearance.');
        } catch (err) {
            sendError(res, err instanceof Error ? err.message : 'Failed to reopen accounts', 400);
        }
    }

    async listSessions(_req: Request, res: Response): Promise<void> {
        try {
            const sessions = await classService.getUniqueSessions();
            sendSuccess(res, sessions);
        } catch {
            sendError(res, 'Failed to fetch sessions', 500);
        }
    }

    async deleteClass(req: Request, res: Response): Promise<void> {
        try {
            const meta = auditService.extractRequestMeta(req);
            await classService.deleteClass({
                classId: req.params['id']!,
                deletedBy: req.user!.userId,
                ...meta,
            });
            sendSuccess(res, { message: 'Class deleted successfully' });
        } catch (err) {
            sendError(res, err instanceof Error ? err.message : 'Failed to delete class', 400);
        }
    }
}

export const classController = new ClassController();
