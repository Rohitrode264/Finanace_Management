import apiClient from '../client';
import type {
    AcademicClass,
    ApiResponse,
    Board,
    ClassSettlementPreview,
    ClassTemplate,
} from '../../types';

export const classesService = {
    // ── Class Templates ──────────────────────────────────────────────────────
    listTemplates: () =>
        apiClient.get<ApiResponse<ClassTemplate[]>>('/classes/templates'),

    createTemplate: (data: { grade: string; stream?: string | null; board: Board }) =>
        apiClient.post<ApiResponse<ClassTemplate>>('/classes/templates', data),

    listSessions: () =>
        apiClient.get<ApiResponse<string[]>>('/classes/sessions'),

    // ── Academic Classes ─────────────────────────────────────────────────────
    listClasses: (academicYear: string) =>
        apiClient.get<ApiResponse<AcademicClass[]>>('/classes', { params: { year: academicYear } }),

    getClass: (id: string) =>
        apiClient.get<ApiResponse<AcademicClass>>(`/classes/${id}`),

    createClass: (data: {
        templateId: string;
        academicYear: string;
        section: string;
        totalFee: number;
        expiresAt: string;
        installmentPlan: Array<{ installmentNo: number; dueDate: string; amount: number }>;
    }) => apiClient.post<ApiResponse<AcademicClass>>('/classes', data),

    updateExpiration: (id: string, expiresAt: string) =>
        apiClient.patch<ApiResponse<AcademicClass>>(`/classes/${id}/expiration`, { expiresAt }),

    getSettlementPreview: (id: string) =>
        apiClient.get<ApiResponse<ClassSettlementPreview>>(`/classes/${id}/settlement-preview`),

    settleAccounts: (
        id: string,
        data: {
            settlements?: Array<{ enrollmentId: string; reason: string }>;
            defaultReason?: string;
            closureNote?: string;
        }
    ) => apiClient.post<ApiResponse<AcademicClass>>(`/classes/${id}/settle-accounts`, data),

    reopenAccounts: (id: string) =>
        apiClient.post<ApiResponse<AcademicClass>>(`/classes/${id}/reopen-accounts`),

    deleteClass: (id: string) =>
        apiClient.delete<ApiResponse<{ message: string }>>(`/classes/${id}`),
};
