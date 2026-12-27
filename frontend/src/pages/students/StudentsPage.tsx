import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import {
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Edit,
  GraduationCap,
  Info,
  Mail,
  MapPin,
  Phone,
  Printer,
  Search,
  Tag,
  Trash2,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { M3Button, M3Card } from '../../components/m3/M3Components';
import { ConfirmModal } from '../../components/ui/ConfirmModal';
import { TruncatedText } from '../../components/ui/TruncatedText';
import { useTopBarStore } from '../../store/topBarStore';
import { usePermission } from '../../hooks/usePermission';
import { useDebounce } from '../../hooks/useDebounce';
import { studentsService } from '../../api/services/students.service';
import apiClient from '../../api/client';
import type { Enrollment, Student, StudentStatus } from '../../types';
import { formatCurrency } from '../../utils/currency';

const STATUS_BADGE_CLS: Record<StudentStatus, string> = {
  ACTIVE: 'bg-tertiary-container text-on-tertiary-container',
  DROPPED: 'bg-error-container text-on-error-container',
  PASSED_OUT: 'bg-surface-container-high text-on-surface-variant',
};

const templateLabel = (cls: Enrollment['academicClassId']) => {
  if (!cls || typeof cls === 'string') return `Class ID: ${cls}`;
  const t = typeof cls.templateId === 'object' ? cls.templateId : null;
  if (t) {
    return `Class ${t.grade}${t.stream ? ` – ${t.stream}` : ''}${t.board ? ` (${t.board})` : ''} — Section ${cls.section}`;
  }
  return `Class ID: ${cls._id} — Section ${cls.section}`;
};

function M3DetailField({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string | number | undefined;
  icon?: React.ElementType;
}) {
  return (
    <div className="flex items-start gap-3 min-w-0">
      {Icon && (
        <div className="w-8 h-8 rounded-xl bg-surface-container flex items-center justify-center text-on-surface-variant shrink-0 mt-0.5">
          <Icon className="w-4 h-4" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-medium text-on-surface-variant">{label}</div>
        <div className="text-sm font-semibold text-on-surface truncate mt-0.5">
          {value || '—'}
        </div>
      </div>
    </div>
  );
}

export function StudentsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const [viewProfileDrawer, setViewProfileDrawer] = useState(false);
  const [selectedStudentForView, setSelectedStudentForView] = useState<Student | null>(null);
  const [profileTab, setProfileTab] = useState<'overview' | 'academic' | 'personal'>('overview');

  const [search, setSearch] = useState('');
  const [program] = useState('');
  const [skip, setSkip] = useState(0);
  const LIMIT = 12;
  const [confirmChange, setConfirmChange] = useState<{
    student: Student;
    newStatus: StudentStatus;
  } | null>(null);
  const dSearch = useDebounce(search);

  const canCreate = usePermission('CREATE_STUDENT');
  const canUpdate = usePermission('UPDATE_STUDENT');
  const canDelete = usePermission('DELETE_STUDENT');
  const [confirmDelete, setConfirmDelete] = useState<Student | null>(null);

  const { data: studentsRes, isLoading } = useQuery({
    queryKey: ['students', skip, dSearch, program],
    queryFn: () =>
      studentsService.list({
        limit: LIMIT,
        skip,
        search: dSearch || undefined,
        program: program || undefined,
      }),
  });

  const students: Student[] = studentsRes?.data?.data?.students ?? [];
  const total: number = studentsRes?.data?.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / LIMIT));
  const page = Math.floor(skip / LIMIT) + 1;

  useEffect(() => {
    setTopBar({
      title: 'Students',
      subtitle:
        total > 0
          ? `${total.toLocaleString()} registered student records`
          : 'Create, view, and manage student records',
      actions: canCreate ? (
        <M3Button variant="filled" size="sm" onClick={() => navigate('/students/new')}>
          <UserPlus className="w-4 h-4" />
          <span>New Admission</span>
        </M3Button>
      ) : undefined,
    });
  }, [setTopBar, total, canCreate, navigate]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  const { data: profileEnrollmentsRes, isLoading: enrollmentsLoading } = useQuery({
    queryKey: ['student-enrollments', selectedStudentForView?._id],
    queryFn: () => apiClient.get(`/enrollments/student/${selectedStudentForView?._id}`),
    enabled: viewProfileDrawer && !!selectedStudentForView,
  });
  const profileEnrollments: (Enrollment & { outstandingBalance?: number })[] =
    profileEnrollmentsRes?.data?.data || [];

  const statusMutation = useMutation({
    mutationFn: ({ student, newStatus }: { student: Student; newStatus: StudentStatus }) =>
      studentsService.updateStatus(student._id, newStatus),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['students'] });
      toast.success(`Student status changed to ${vars.newStatus}`);
      setConfirmChange(null);
    },
    onError: (e: unknown) => {
      const msg =
        (e as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'Status update failed';
      toast.error(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (studentId: string) => apiClient.delete(`/students/${studentId}/everything`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['students'] });
      toast.success('Student fully deleted');
      setConfirmDelete(null);
      setViewProfileDrawer(false);
    },
    onError: (e: unknown) => {
      const msg =
        (e as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'Failed to delete student';
      toast.error(msg);
    },
  });

  const openProfile = (student: Student) => {
    setSelectedStudentForView(student);
    setProfileTab('overview');
    setViewProfileDrawer(true);
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-4">
      <M3Card variant="elevated" className="overflow-hidden">
        {/* ── Search & Count Toolbar ── */}
        <div className="p-4 sm:px-5 border-b border-outline-variant/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-on-surface-variant absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setSkip(0);
              }}
              placeholder="Search name, admission no., phone..."
              className="w-full h-9 pl-9 pr-8 rounded-full bg-surface-container-low border border-outline-variant/70 text-xs sm:text-[13px] text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary focus:bg-surface-container-lowest transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSkip(0);
                }}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 text-xs text-on-surface-variant">
            <span>
              Showing <strong className="text-on-surface tabular-nums">{students.length}</strong> of{' '}
              <strong className="text-on-surface tabular-nums">{total}</strong>
            </span>
          </div>
        </div>

        {/* ── Desktop Table View ── */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant/60 bg-surface-container-low/70 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                <th className="py-3 pl-5 pr-3">Student</th>
                <th className="py-3 px-3">Father</th>
                <th className="py-3 px-3">Mother</th>
                <th className="py-3 px-3">Enrollment</th>
                <th className="py-3 px-3">School</th>
                <th className="py-3 px-3">City</th>
                <th className="py-3 px-3">Status</th>
                {canUpdate && <th className="py-3 pl-3 pr-5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/50 text-sm">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: canUpdate ? 8 : 7 }).map((_, j) => (
                      <td key={j} className="py-4 px-3 first:pl-5 last:pr-5">
                        <div className="h-4 rounded bg-surface-container animate-pulse w-4/5" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : students.length === 0 ? (
                <tr>
                  <td
                    colSpan={canUpdate ? 8 : 7}
                    className="py-12 text-center text-sm text-on-surface-variant"
                  >
                    No students found matching your criteria.
                  </td>
                </tr>
              ) : (
                students.map((s) => {
                  const statusCls =
                    STATUS_BADGE_CLS[s.status] ?? 'bg-surface-container text-on-surface-variant';
                  return (
                    <tr
                      key={s._id}
                      onClick={() => openProfile(s)}
                      className="hover:bg-surface-container-low/70 transition-colors cursor-pointer"
                    >
                      <td className="py-3 pl-5 pr-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center text-xs font-bold shrink-0">
                            {s.firstName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-on-surface truncate">
                              {s.firstName} {s.lastName}
                            </div>
                            <div className="text-[11px] font-mono text-on-surface-variant">
                              {s.admissionNumber}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="text-[13px] font-medium text-on-surface tabular-nums">
                          {s.phone}
                        </div>
                        <div className="text-xs text-on-surface-variant">
                          <TruncatedText
                            text={s.fatherName}
                            maxWidth="130px"
                            modalTitle="Father's Name"
                          />
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="text-[13px] font-medium text-on-surface tabular-nums">
                          {s.motherPhone || '—'}
                        </div>
                        <div className="text-xs text-on-surface-variant">
                          <TruncatedText
                            text={s.motherName || '—'}
                            maxWidth="130px"
                            modalTitle="Mother's Name"
                          />
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        {s.currentEnrollment ? (
                          <div>
                            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface">
                              <BookOpen className="w-3.5 h-3.5 text-primary shrink-0" />
                              <span>{s.currentEnrollment.className}</span>
                            </div>
                            <div className="text-[11px] text-on-surface-variant mt-0.5">
                              {s.currentEnrollment.academicYear}
                              {s.currentEnrollment.section
                                ? ` · Sec ${s.currentEnrollment.section}`
                                : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs italic text-on-surface-variant">
                            Not Enrolled
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-xs text-on-surface-variant">
                        <TruncatedText
                          text={s.schoolName || '—'}
                          maxWidth="140px"
                          modalTitle="School Name"
                        />
                      </td>

                      <td className="py-3 px-3 text-xs font-medium text-on-surface-variant">
                        {s.address?.city || '—'}
                      </td>

                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide ${statusCls}`}
                        >
                          {s.status.replace('_', ' ')}
                        </span>
                      </td>

                      {canUpdate && (
                        <td
                          className="py-3 pl-3 pr-5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <select
                            value={s.status}
                            onChange={(e) =>
                              setConfirmChange({
                                student: s,
                                newStatus: e.target.value as StudentStatus,
                              })
                            }
                            className="h-8 px-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs font-medium text-on-surface focus:outline-none focus:border-primary cursor-pointer"
                          >
                            <option value="ACTIVE">Mark Active</option>
                            <option value="DROPPED">Mark Dropped</option>
                            <option value="PASSED_OUT">Passed Out</option>
                          </select>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ── Mobile Card List ── */}
        <div className="md:hidden divide-y divide-outline-variant/60">
          {isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="p-4 space-y-2.5">
                <div className="h-4 w-2/5 rounded bg-surface-container animate-pulse" />
                <div className="h-3 w-3/4 rounded bg-surface-container animate-pulse" />
                <div className="h-3 w-1/2 rounded bg-surface-container animate-pulse" />
              </div>
            ))
          ) : students.length === 0 ? (
            <div className="p-10 text-center text-sm text-on-surface-variant">
              No students found matching your criteria.
            </div>
          ) : (
            students.map((s) => {
              const statusCls =
                STATUS_BADGE_CLS[s.status] ?? 'bg-surface-container text-on-surface-variant';
              return (
                <div
                  key={s._id}
                  onClick={() => openProfile(s)}
                  className="p-4 space-y-3 active:bg-surface-container-low transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center text-xs font-bold shrink-0">
                        {s.firstName.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-on-surface truncate">
                          {s.firstName} {s.lastName}
                        </div>
                        <div className="text-[11px] font-mono text-on-surface-variant">
                          {s.admissionNumber}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 ${statusCls}`}
                    >
                      {s.status.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-surface-container-low">
                      <div className="text-[10.5px] text-on-surface-variant">Enrollment</div>
                      <div className="font-semibold text-on-surface truncate mt-0.5">
                        {s.currentEnrollment
                          ? `${s.currentEnrollment.className} (${s.currentEnrollment.academicYear})`
                          : 'Not Enrolled'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-surface-container-low">
                      <div className="text-[10.5px] text-on-surface-variant">Father Contact</div>
                      <div className="font-semibold text-on-surface truncate mt-0.5">
                        {s.phone}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-surface-container-low">
                      <div className="text-[10.5px] text-on-surface-variant">Mother Contact</div>
                      <div className="font-semibold text-on-surface truncate mt-0.5">
                        {s.motherPhone || '—'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-surface-container-low">
                      <div className="text-[10.5px] text-on-surface-variant">City</div>
                      <div className="font-semibold text-on-surface truncate mt-0.5">
                        {s.address?.city || '—'}
                      </div>
                    </div>
                  </div>

                  {canUpdate && (
                    <div
                      className="flex justify-end pt-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <select
                        value={s.status}
                        onChange={(e) =>
                          setConfirmChange({
                            student: s,
                            newStatus: e.target.value as StudentStatus,
                          })
                        }
                        className="h-8 px-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-xs font-medium text-on-surface"
                      >
                        <option value="ACTIVE">Mark Active</option>
                        <option value="DROPPED">Mark Dropped</option>
                        <option value="PASSED_OUT">Passed Out</option>
                      </select>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* ── Pagination Footer ── */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-outline-variant/60 bg-surface-container-low/50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-on-surface-variant">
            Page <strong className="text-on-surface tabular-nums">{page}</strong> of{' '}
            <strong className="text-on-surface tabular-nums">{totalPages}</strong> ·{' '}
            <strong className="text-on-surface tabular-nums">{total}</strong> students
          </div>

          <div className="flex items-center gap-2">
            <M3Button
              variant="outlined"
              size="sm"
              disabled={skip === 0}
              onClick={() => setSkip(Math.max(0, skip - LIMIT))}
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </M3Button>
            <M3Button
              variant="outlined"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setSkip(skip + LIMIT)}
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </M3Button>
          </div>
        </div>
      </M3Card>

      {/* ── Confirm Status Change Modal ── */}
      <ConfirmModal
        open={!!confirmChange}
        onClose={() => setConfirmChange(null)}
        onConfirm={() => confirmChange && statusMutation.mutate(confirmChange)}
        title="Change Student Status"
        message={`Change ${confirmChange?.student.firstName} ${confirmChange?.student.lastName}'s status to "${confirmChange?.newStatus}"?`}
        variant={confirmChange?.newStatus === 'DROPPED' ? 'danger' : 'primary'}
        loading={statusMutation.isPending}
      />

      {/* ── Confirm Delete Modal ── */}
      <ConfirmModal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => confirmDelete && deleteMutation.mutate(confirmDelete._id)}
        title="Fully Delete Student"
        message={`Are you absolutely sure you want to permanently delete ${confirmDelete?.firstName} ${confirmDelete?.lastName}? This will also delete all their enrollments, payments, receipts, and ledger entries. This action CANNOT be undone.`}
        variant="danger"
        loading={deleteMutation.isPending}
      />

      {/* ── M3 Student Profile Side Sheet ── */}
      {createPortal(
        <AnimatePresence>
          {viewProfileDrawer && selectedStudentForView && (
            <div className="fixed inset-0 z-[1000] flex justify-end">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
                className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
                onClick={() => setViewProfileDrawer(false)}
              />

              <motion.div
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ duration: 0.3, ease: [0.2, 0, 0, 1] }}
                className="relative z-[1001] w-full max-w-[540px] h-full bg-surface border-l border-outline-variant sm:rounded-l-3xl shadow-2xl flex flex-col overflow-hidden will-change-transform"
              >
              {/* Top Hero Surface */}
              <div className="bg-surface-container-lowest p-5 border-b border-outline-variant/60 space-y-4 shrink-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-13 h-13 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center text-lg font-bold shrink-0">
                      {selectedStudentForView.firstName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-lg font-bold text-on-surface truncate leading-tight">
                        {selectedStudentForView.firstName} {selectedStudentForView.lastName}
                      </h2>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                        <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant">
                          {selectedStudentForView.admissionNumber}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                            STATUS_BADGE_CLS[selectedStudentForView.status]
                          }`}
                        >
                          {selectedStudentForView.status.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setViewProfileDrawer(false)}
                    title="Close"
                    className="w-9 h-9 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-on-surface flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Action Pills */}
                <div className="flex flex-wrap items-center gap-2">
                  <M3Button
                    variant="tonal"
                    size="sm"
                    onClick={() => navigate(`/students/${selectedStudentForView._id}/edit`)}
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>Edit Profile</span>
                  </M3Button>
                  <M3Button
                    variant="outlined"
                    size="sm"
                    onClick={() =>
                      window.open(`/students/${selectedStudentForView._id}/print`, '_blank')
                    }
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Form</span>
                  </M3Button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(selectedStudentForView)}
                      className="ml-auto inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-semibold text-error hover:bg-error-container/70 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>

                {/* M3 Segmented Tab Bar */}
                <div className="grid grid-cols-3 p-1 rounded-full bg-surface-container">
                  {(['overview', 'academic', 'personal'] as const).map((tab) => {
                    const active = profileTab === tab;
                    return (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setProfileTab(tab)}
                        className={`h-8 rounded-full text-xs font-semibold capitalize transition-all cursor-pointer ${
                          active
                            ? 'bg-surface-container-lowest text-on-surface shadow-2xs'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        {tab}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tab Body */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {profileTab === 'overview' && (
                  <>
                    <M3Card variant="elevated" className="p-4">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant mb-3">
                        Contact &amp; Admission
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <M3DetailField
                          label="Contact Number"
                          value={selectedStudentForView.phone}
                          icon={Phone}
                        />
                        <M3DetailField
                          label="Mother's Phone"
                          value={selectedStudentForView.motherPhone}
                          icon={Phone}
                        />
                        <M3DetailField
                          label="Email Address"
                          value={selectedStudentForView.email}
                          icon={Mail}
                        />
                        <M3DetailField
                          label="Admitted On"
                          value={format(
                            new Date(selectedStudentForView.createdAt),
                            'dd MMM yyyy'
                          )}
                          icon={Calendar}
                        />
                      </div>
                    </M3Card>

                    <div className="space-y-2.5">
                      <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                        Current Enrollments
                      </div>
                      {enrollmentsLoading ? (
                        <div className="h-24 rounded-2xl bg-surface-container animate-pulse" />
                      ) : profileEnrollments.length === 0 ? (
                        <M3Card variant="elevated" className="p-5 text-center text-sm text-on-surface-variant">
                          No enrollment history found.
                        </M3Card>
                      ) : (
                        profileEnrollments.map((en) => (
                          <M3Card
                            key={en._id}
                            variant="elevated"
                            className="p-4 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-on-surface">
                                  Session {en.academicYear}
                                </div>
                                <div className="text-xs text-on-surface-variant mt-0.5">
                                  {templateLabel(en.academicClassId)}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-sm font-bold text-on-surface tabular-nums">
                                  {formatCurrency(en.netFee)}
                                </div>
                                <div className="text-[10.5px] text-on-surface-variant uppercase">
                                  Net Fee
                                </div>
                              </div>
                            </div>
                            <div className="pt-2.5 border-t border-outline-variant/50 flex items-center justify-between text-xs">
                              <span className="text-on-surface-variant">Outstanding Balance</span>
                              <span
                                className={`font-semibold tabular-nums ${
                                  (en.outstandingBalance ?? 0) > 0
                                    ? 'text-error'
                                    : 'text-on-surface'
                                }`}
                              >
                                {formatCurrency(en.outstandingBalance ?? 0)}
                              </span>
                            </div>
                          </M3Card>
                        ))
                      )}
                    </div>
                  </>
                )}

                {profileTab === 'academic' && (
                  <M3Card variant="elevated" className="p-4 sm:p-5 space-y-4">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                      Education Background
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <M3DetailField
                        label="Previous School"
                        value={selectedStudentForView.history?.previousSchool}
                        icon={GraduationCap}
                      />
                      <M3DetailField
                        label="Passout Year"
                        value={selectedStudentForView.history?.yearPassout}
                        icon={Calendar}
                      />
                      <M3DetailField
                        label="Percentage / Grade"
                        value={selectedStudentForView.history?.percentage}
                        icon={Info}
                      />
                    </div>
                    <div className="pt-3 border-t border-outline-variant/50">
                      <div className="text-[11px] font-medium text-on-surface-variant mb-1">
                        Counseling Notes
                      </div>
                      <p className="text-sm text-on-surface leading-relaxed">
                        {selectedStudentForView.history?.extraNote ||
                          'No additional notes provided.'}
                      </p>
                    </div>
                  </M3Card>
                )}

                {profileTab === 'personal' && (
                  <div className="space-y-4">
                    <M3Card variant="elevated" className="p-4 sm:p-5 space-y-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                        Identity &amp; Address
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <M3DetailField
                          label="Blood Group"
                          value={selectedStudentForView.bloodGroup}
                          icon={Tag}
                        />
                        <M3DetailField
                          label="Category"
                          value={selectedStudentForView.program}
                          icon={User}
                        />
                      </div>
                      <div className="pt-3 border-t border-outline-variant/50">
                        <M3DetailField
                          label="Residential Address"
                          value={`${selectedStudentForView.address?.street || ''}, ${
                            selectedStudentForView.address?.city || ''
                          }, ${selectedStudentForView.address?.state || ''} - ${
                            selectedStudentForView.address?.zipCode || ''
                          }`}
                          icon={MapPin}
                        />
                      </div>
                    </M3Card>

                    <M3Card variant="elevated" className="p-4 sm:p-5 space-y-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                        Parental Information
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <M3DetailField
                          label="Father's Full Name"
                          value={selectedStudentForView.fatherName}
                          icon={User}
                        />
                        <M3DetailField
                          label="Mother's Full Name"
                          value={selectedStudentForView.motherName}
                          icon={User}
                        />
                      </div>
                    </M3Card>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
}
