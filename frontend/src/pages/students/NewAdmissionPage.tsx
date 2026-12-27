import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Info,
  Printer,
  Search,
  Tag,
  User,
} from 'lucide-react';
import { M3Button, M3Card } from '../../components/m3/M3Components';
import { useTopBarStore } from '../../store/topBarStore';
import { usePermission } from '../../hooks/usePermission';
import { studentsService } from '../../api/services/students.service';
import { enrollmentService } from '../../api/services/enrollment.service';
import { classesService } from '../../api/services/classes.service';
import { formatCurrency } from '../../utils/currency';
import type { AcademicClass, ClassTemplate, Student } from '../../types';

const isCETClass = (cls: AcademicClass): boolean => {
  const t = typeof cls.templateId === 'object' ? (cls.templateId as ClassTemplate) : null;
  if (!t) return false;
  const label = `Class ${t.grade}${t.stream ? ` ${t.stream}` : ''}${t.board ? ` (${t.board})` : ''}`;
  return label.toUpperCase().includes('CET');
};

const CURRENT_YEAR = `${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(-2)}`;

const studentSchema = z.object({
  admissionNumber: z.string().optional().or(z.literal('')),
  firstName: z.string().min(1, 'First name is required').max(100),
  lastName: z.string().min(1, 'Last name is required').max(100),
  dob: z.string().optional(),
  phone: z.string().min(10, "Father's phone must be 10 digits"),
  motherPhone: z.string().min(10, "Mother's phone must be 10 digits").optional().or(z.literal('')),
  email: z.string().email('Invalid email format').optional().or(z.literal('')),
  fatherName: z.string().min(1, "Father's name is required").max(100),
  motherName: z.string().max(100).optional().or(z.literal('')),
  schoolName: z.string().max(200).optional().or(z.literal('')),
  bloodGroup: z.string().optional(),
  address: z
    .object({
      street: z.string().optional(),
      city: z.string().optional(),
      state: z.string().optional(),
      zipCode: z.string().optional(),
    })
    .optional(),
  history: z
    .object({
      previousSchool: z.string().optional(),
      percentage: z.string().optional(),
      yearPassout: z.string().optional(),
      extraNote: z.string().optional(),
    })
    .optional(),
  whatsappNumber: z.string().optional().or(z.literal('')),
  cetBucket: z.enum(['PCM', 'PCB']).optional().or(z.literal('')),
});

type StudentForm = z.infer<typeof studentSchema>;

const formatName = (name: string): string => {
  if (!name) return '';
  return name
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
};

function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'response' in err) {
    const resp = (err as { response?: { data?: { error?: string; message?: string } } }).response;
    if (resp?.data?.error) return resp.data.error;
    if (resp?.data?.message) return resp.data.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

const INPUT_BASE =
  'w-full h-10 px-3.5 rounded-xl bg-surface-container border border-outline-variant text-sm text-on-surface placeholder:text-on-surface-variant/65 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-all';

export function NewAdmissionPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

  const [selectedSessionOverride, setSelectedSessionOverride] = useState<string | null>(null);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [createdStudentId, setCreatedStudentId] = useState<string | null>(null);

  const [selectedClassId, setSelectedClassId] = useState('');
  const [concessionType, setConcessionType] = useState<'NONE' | 'PERCENTAGE' | 'FLAT'>('NONE');
  const [concessionValue, setConcessionValue] = useState<number>(0);
  const [concessionReason, setConcessionReason] = useState('');

  const canCreate = usePermission('CREATE_STUDENT');

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
    getValues,
    trigger,
    setValue,
    reset,
  } = useForm<StudentForm>({
    resolver: zodResolver(studentSchema),
    defaultValues: {
      email: '',
      bloodGroup: '',
      phone: '',
      motherPhone: '',
      whatsappNumber: '',
      cetBucket: undefined,
      address: { street: '', city: '', state: '', zipCode: '' },
    },
  });

  const watchedFirstName = useWatch({ control, name: 'firstName' });
  const watchedLastName = useWatch({ control, name: 'lastName' });

  const { data: sessionsRes } = useQuery({
    queryKey: ['unique-sessions'],
    queryFn: () => classesService.listSessions(),
  });
  const sessions: string[] = sessionsRes?.data?.data ?? [];

  const defaultSession =
    sessions.length > 0
      ? sessions.includes(CURRENT_YEAR)
        ? CURRENT_YEAR
        : sessions[0]
      : CURRENT_YEAR;
  const enrollYear = selectedSessionOverride ?? defaultSession;

  const { data: classesRes, isLoading: classesLoading } = useQuery({
    queryKey: ['classes-for-admission', enrollYear],
    queryFn: () => classesService.listClasses(enrollYear),
  });
  const classes: AcademicClass[] = classesRes?.data?.data ?? [];

  const selectedClass = classes.find((c) => c._id === selectedClassId);
  const isCET = selectedClass ? isCETClass(selectedClass) : false;

  useEffect(() => {
    if (!isCET) {
      setValue('whatsappNumber', '');
      setValue('cetBucket', undefined);
    }
  }, [isCET, setValue]);

  const { data: schoolsRes } = useQuery({
    queryKey: ['unique-schools'],
    queryFn: () => studentsService.getSchools(),
  });
  const uniqueSchools = schoolsRes?.data?.data ?? [];

  const { data: citiesRes } = useQuery({
    queryKey: ['unique-cities'],
    queryFn: () => studentsService.getCities(),
  });
  const uniqueCities = citiesRes?.data?.data ?? [];

  const { data: statesRes } = useQuery({
    queryKey: ['unique-states'],
    queryFn: () => studentsService.getStates(),
  });
  const uniqueStates = statesRes?.data?.data ?? [];

  const admissionMutation = useMutation({
    mutationFn: async (studentData: StudentForm) => {
      const formattedData: Partial<Student> = {
        admissionNumber: studentData.admissionNumber?.trim() || '',
        firstName: formatName(studentData.firstName),
        lastName: formatName(studentData.lastName),
        dob: studentData.dob || undefined,
        fatherName: formatName(studentData.fatherName),
        motherName: studentData.motherName ? formatName(studentData.motherName) : '',
        phone: studentData.phone.trim(),
        motherPhone: studentData.motherPhone ? studentData.motherPhone.trim() : '',
        email: studentData.email || undefined,
        schoolName: studentData.schoolName || undefined,
        bloodGroup: studentData.bloodGroup || undefined,
        address: studentData.address,
        history: studentData.history,
        whatsappNumber: studentData.whatsappNumber ? studentData.whatsappNumber.trim() : '',
        cetBucket: studentData.cetBucket === 'PCM' || studentData.cetBucket === 'PCB'
          ? studentData.cetBucket
          : undefined,
      };

      const studentRes = await studentsService.create(formattedData);
      const newStudentId = studentRes.data?.data?._id;
      if (!newStudentId) throw new Error('Failed to create student record');

      if (formattedData.schoolName) qc.invalidateQueries({ queryKey: ['unique-schools'] });
      if (formattedData.address?.city) qc.invalidateQueries({ queryKey: ['unique-cities'] });
      if (formattedData.address?.state) qc.invalidateQueries({ queryKey: ['unique-states'] });

      if (selectedClassId) {
        const enrollRes = await enrollmentService.enroll({
          studentId: newStudentId,
          academicClassId: selectedClassId,
        });
        const enrollmentId = enrollRes.data?.data?._id;

        if (enrollmentId && concessionType !== 'NONE' && concessionValue > 0) {
          await enrollmentService.applyConcession(enrollmentId, {
            concessionType,
            concessionValue,
            reason: concessionReason || 'Admissions standard concession',
          });
        }
      }
      return newStudentId;
    },
    onSuccess: (newId) => {
      qc.invalidateQueries({ queryKey: ['students'] });
      qc.invalidateQueries({ queryKey: ['all-enrollments'] });
      qc.invalidateQueries({ queryKey: ['admissions-daily'] });
      toast.success('Admission completed successfully');
      setCreatedStudentId(newId);
      setWizardStep(4);
    },
    onError: (err: unknown) => toast.error(getApiErrorMessage(err, 'Admission failed midway')),
  });

  const handleStep1Next = async () => {
    if (isCET) {
      await trigger(['whatsappNumber', 'cetBucket']);
      const whatsapp = getValues('whatsappNumber');
      const bucket = getValues('cetBucket');
      if (!whatsapp || !bucket) {
        toast.error('WhatsApp Number and CET Bucket are required for CET students.');
        return;
      }
    }
    handleSubmit(() => setWizardStep(2))();
  };

  const templateLabel = (cls: AcademicClass) => {
    const t = typeof cls.templateId === 'object' ? (cls.templateId as ClassTemplate) : null;
    if (t) {
      return `Class ${t.grade}${t.stream ? ` · ${t.stream}` : ''}${t.board ? ` (${t.board})` : ''}`;
    }
    return `Class ID: ${cls._id.slice(-6)}`;
  };

  useEffect(() => {
    setTopBar({
      title: 'New Admission',
      subtitle: 'Register a student profile, assign their academic class, and configure fee concessions',
      actions: (
        <M3Button variant="outlined" size="sm" onClick={() => navigate('/students')}>
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Students</span>
        </M3Button>
      ),
    });
  }, [setTopBar, navigate]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  if (!canCreate) {
    return (
      <M3Card variant="outlined" className="p-10 text-center space-y-3 max-w-lg mx-auto">
        <h3 className="text-base font-bold text-error">Access Denied</h3>
        <p className="text-xs text-on-surface-variant">
          You do not have permission to perform new student admissions.
        </p>
        <div className="pt-2">
          <M3Button variant="tonal" size="sm" onClick={() => navigate('/students')}>
            Back to Students
          </M3Button>
        </div>
      </M3Card>
    );
  }

  const wizardSteps = [
    { step: 1 as const, label: 'Student Details', detail: watchedFirstName ? `${watchedFirstName} ${watchedLastName ?? ''}`.trim() : 'Personal & family' },
    { step: 2 as const, label: 'Assign Course', detail: selectedClass ? templateLabel(selectedClass) : 'Class & session' },
    { step: 3 as const, label: 'Concession', detail: concessionType === 'NONE' ? 'Standard fee' : concessionType === 'PERCENTAGE' ? `${concessionValue}% off` : `${formatCurrency(concessionValue)} off` },
  ];

  const baseFee = selectedClass?.totalFee ?? 0;
  const concessionAmount =
    concessionType === 'PERCENTAGE'
      ? (baseFee * (concessionValue || 0)) / 100
      : concessionType === 'FLAT'
      ? concessionValue || 0
      : 0;
  const netPayable = Math.max(0, baseFee - concessionAmount);

  return (
    <div className="space-y-4">
      {/* Google Material 3 Step Progression Band */}
      {wizardStep < 4 && (
        <div className="w-full">
          <div className="hidden sm:grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-surface-container border border-outline-variant/45">
            {wizardSteps.map((item) => {
              const isDone = wizardStep > item.step;
              const isActive = wizardStep === item.step;
              const clickable = isDone;
              return (
                <button
                  key={item.step}
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && setWizardStep(item.step)}
                  className={`relative flex items-center gap-3 px-4 py-2.5 rounded-xl text-left transition-all ${
                    isActive
                      ? 'bg-surface-container-lowest shadow-xs ring-1 ring-outline-variant/60'
                      : clickable
                      ? 'hover:bg-surface-container-lowest/65 cursor-pointer'
                      : 'cursor-default'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-full text-xs font-bold inline-flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-primary text-on-primary shadow-2xs'
                        : isDone
                        ? 'bg-primary-container text-on-primary-container'
                        : 'bg-surface-container-high text-on-surface-variant/80'
                    }`}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" strokeWidth={2.5} /> : item.step}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className={`text-xs font-semibold truncate ${isActive ? 'text-primary' : 'text-on-surface'}`}>
                      {item.label}
                    </div>
                    <div className="text-[11px] text-on-surface-variant truncate">{item.detail}</div>
                  </div>
                  {isActive && <span className="absolute inset-x-4 bottom-0 h-[2.5px] rounded-full bg-primary" />}
                </button>
              );
            })}
          </div>

          <div className="sm:hidden rounded-2xl bg-surface-container-lowest border border-outline-variant/55 p-3.5 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-primary-container text-on-primary-container text-[11px] font-bold">
                  Step {wizardStep} of 3
                </span>
                <span className="text-sm font-bold text-on-surface">
                  {wizardSteps[wizardStep - 1]?.label}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {wizardSteps.map((item) => (
                <div
                  key={item.step}
                  className={`h-1.5 rounded-full transition-colors ${
                    wizardStep === item.step
                      ? 'bg-primary'
                      : wizardStep > item.step
                      ? 'bg-primary/45'
                      : 'bg-surface-container-high'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Main Wizard Card */}
        <div className="lg:col-span-8">
          <M3Card variant="elevated" className="p-5 sm:p-6">
            {wizardStep === 1 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleStep1Next();
                }}
                className="space-y-6"
              >
                <div>
                  <h2 className="text-base font-bold text-on-surface">Personal &amp; Guardian Details</h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Required fields are marked with *. Admission ID is auto-generated on submit.
                  </p>
                </div>

                <div className="space-y-5">
                  {/* Section 1 */}
                  <div className="space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                      Student Identity
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          Admission Number
                        </label>
                        <input
                          value="Auto-generated on submit"
                          readOnly
                          className="w-full h-10 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/60 text-xs font-semibold text-on-surface-variant cursor-not-allowed"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          Date of Birth
                        </label>
                        <input type="date" {...register('dob')} className={INPUT_BASE} />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          First Name *
                        </label>
                        <input
                          {...register('firstName')}
                          placeholder="First name"
                          className={`${INPUT_BASE} ${errors.firstName ? 'border-error' : ''}`}
                        />
                        {errors.firstName && (
                          <p className="text-xs text-error mt-1">{errors.firstName.message}</p>
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          Last Name *
                        </label>
                        <input
                          {...register('lastName')}
                          placeholder="Last name"
                          className={`${INPUT_BASE} ${errors.lastName ? 'border-error' : ''}`}
                        />
                        {errors.lastName && (
                          <p className="text-xs text-error mt-1">{errors.lastName.message}</p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Section 2 */}
                  <div className="space-y-3 pt-4 border-t border-outline-variant/45">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                      Parent &amp; Contact Information
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          Father&apos;s Name *
                        </label>
                        <input
                          {...register('fatherName')}
                          placeholder="Father's full name"
                          className={`${INPUT_BASE} ${errors.fatherName ? 'border-error' : ''}`}
                        />
                        {errors.fatherName && (
                          <p className="text-xs text-error mt-1">{errors.fatherName.message}</p>
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          Contact Phone *
                        </label>
                        <input
                          {...register('phone')}
                          inputMode="numeric"
                          placeholder="Primary 10-digit number"
                          className={`${INPUT_BASE} ${errors.phone ? 'border-error' : ''}`}
                        />
                        {errors.phone && (
                          <p className="text-xs text-error mt-1">{errors.phone.message}</p>
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          Mother&apos;s Name
                        </label>
                        <input
                          {...register('motherName')}
                          placeholder="Mother's full name"
                          className={INPUT_BASE}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          Mother&apos;s Phone
                        </label>
                        <input
                          {...register('motherPhone')}
                          inputMode="numeric"
                          placeholder="Secondary 10-digit number"
                          className={`${INPUT_BASE} ${errors.motherPhone ? 'border-error' : ''}`}
                        />
                        {errors.motherPhone && (
                          <p className="text-xs text-error mt-1">{errors.motherPhone.message}</p>
                        )}
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          Email
                        </label>
                        <input
                          {...register('email')}
                          placeholder="student@example.com"
                          className={`${INPUT_BASE} ${errors.email ? 'border-error' : ''}`}
                        />
                        {errors.email && (
                          <p className="text-xs text-error mt-1">{errors.email.message}</p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Section 3 */}
                  <div className="space-y-3 pt-4 border-t border-outline-variant/45">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                      School &amp; Location
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          Current School
                        </label>
                        <datalist id="schools-list">
                          {uniqueSchools.map((s) => (
                            <option key={s} value={s} />
                          ))}
                        </datalist>
                        <input
                          {...register('schoolName')}
                          list="schools-list"
                          placeholder="Name of current school"
                          className={INPUT_BASE}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          City
                        </label>
                        <datalist id="cities-list">
                          {uniqueCities.map((c) => (
                            <option key={c} value={c} />
                          ))}
                        </datalist>
                        <input
                          {...register('address.city')}
                          list="cities-list"
                          placeholder="e.g. Nagpur"
                          className={INPUT_BASE}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          State
                        </label>
                        <datalist id="states-list">
                          {uniqueStates.map((s) => (
                            <option key={s} value={s} />
                          ))}
                        </datalist>
                        <input
                          {...register('address.state')}
                          list="states-list"
                          placeholder="e.g. Maharashtra"
                          className={INPUT_BASE}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-outline-variant/50">
                  <M3Button variant="outlined" type="button" onClick={() => navigate('/students')}>
                    Cancel
                  </M3Button>
                  <M3Button variant="filled" type="submit">
                    <span>Next: Course Selection</span>
                    <ChevronRight className="w-4 h-4" />
                  </M3Button>
                </div>
              </form>
            )}

            {wizardStep === 2 && (
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-on-surface">Assign Course</h2>
                    <p className="text-xs text-on-surface-variant mt-0.5">
                      Select the academic class and program for {enrollYear}.
                    </p>
                  </div>
                  <div className="w-full sm:w-48">
                    <label className="block text-[11px] font-semibold text-on-surface-variant mb-1">
                      Academic Session
                    </label>
                    <select
                      value={enrollYear}
                      disabled={sessions.length === 0}
                      onChange={(e) => {
                        setSelectedSessionOverride(e.target.value);
                        setSelectedClassId('');
                      }}
                      className={INPUT_BASE}
                    >
                      {sessions.length === 0 ? (
                        <option value="">No Sessions</option>
                      ) : (
                        sessions.map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                </div>

                <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {classesLoading ? (
                    Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="h-20 rounded-2xl bg-surface-container animate-pulse" />
                    ))
                  ) : classes.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl bg-surface-container-low border border-dashed border-outline-variant">
                      <Search className="w-7 h-7 text-on-surface-variant/50 mx-auto mb-2" />
                      <div className="text-sm font-bold text-on-surface">No Classes Found</div>
                      <p className="text-xs text-on-surface-variant mt-1">
                        No active classes exist for <strong>{enrollYear}</strong>. Pick another session
                        or skip course assignment.
                      </p>
                    </div>
                  ) : (
                    classes.map((cls) => {
                      const picked = selectedClassId === cls._id;
                      const isExpired = Boolean(cls.accountSummary?.isExpired);
                      return (
                        <button
                          key={cls._id}
                          type="button"
                          disabled={isExpired}
                          onClick={() => !isExpired && setSelectedClassId(cls._id)}
                          className={`w-full p-4 rounded-2xl border text-left flex items-center justify-between gap-4 transition-all ${
                            isExpired
                              ? 'opacity-55 cursor-not-allowed bg-surface-container border-outline-variant/40'
                              : picked
                              ? 'bg-primary-container/40 border-primary ring-1 ring-primary/25 cursor-pointer'
                              : 'bg-surface-container-low/70 border-outline-variant/65 hover:bg-surface-container cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                picked
                                  ? 'bg-primary text-on-primary'
                                  : 'bg-surface-container-high text-primary'
                              }`}
                            >
                              <GraduationCap className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <div
                                className={`text-sm font-bold truncate ${
                                  picked ? 'text-primary' : 'text-on-surface'
                                }`}
                              >
                                {templateLabel(cls)}
                              </div>
                              <div className="text-xs text-on-surface-variant mt-0.5 flex flex-wrap items-center gap-1.5">
                                <span>
                                  Section <strong>{cls.section}</strong> · Session{' '}
                                  <strong>{cls.academicYear}</strong>
                                </span>
                                {isExpired && (
                                  <span className="inline-flex px-1.5 py-0.5 rounded-full bg-error-container text-on-error-container text-[10px] font-bold">
                                    Expired
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-base font-bold text-tertiary tabular-nums">
                              {formatCurrency(cls.totalFee)}
                            </div>
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">
                              Program Fee
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                {/* CET Portal Activation Section */}
                {isCET && (
                  <div className="rounded-2xl border border-primary/35 overflow-hidden bg-surface-container-lowest">
                    <div className="p-4 bg-primary-container/45 border-b border-primary/20 flex items-start gap-3">
                      <div className="w-9 h-9 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
                        <GraduationCap className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-on-surface">
                          Learning Portal Access (CET)
                        </div>
                        <p className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">
                          Required for OTP-based login and subject access on the NCP Learning Portal.
                        </p>
                      </div>
                    </div>

                    <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          WhatsApp Number *
                        </label>
                        <input
                          {...register('whatsappNumber')}
                          inputMode="numeric"
                          placeholder="10-digit OTP number"
                          className={`${INPUT_BASE} ${errors.whatsappNumber ? 'border-error' : ''}`}
                        />
                        {errors.whatsappNumber && (
                          <p className="text-xs text-error mt-1">{errors.whatsappNumber.message}</p>
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          Subject Bucket *
                        </label>
                        <select
                          {...register('cetBucket')}
                          className={`${INPUT_BASE} ${errors.cetBucket ? 'border-error' : ''}`}
                        >
                          <option value="">Select subject group</option>
                          <option value="PCM">PCM — Physics, Chemistry &amp; Maths</option>
                          <option value="PCB">PCB — Physics, Chemistry &amp; Biology</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-4 border-t border-outline-variant/50">
                  <M3Button variant="outlined" type="button" onClick={() => setWizardStep(1)}>
                    <ChevronLeft className="w-4 h-4" />
                    <span>Back</span>
                  </M3Button>
                  <div className="flex items-center gap-2 sm:justify-end">
                    <M3Button
                      variant="text"
                      type="button"
                      onClick={() => {
                        setSelectedClassId('');
                        setWizardStep(3);
                      }}
                    >
                      Skip Course
                    </M3Button>
                    <M3Button
                      variant="filled"
                      type="button"
                      disabled={!selectedClassId && !enrollYear}
                      onClick={async () => {
                        if (isCET) {
                          await trigger(['whatsappNumber', 'cetBucket']);
                          const whatsapp = getValues('whatsappNumber');
                          const bucket = getValues('cetBucket');
                          if (!whatsapp || !bucket) {
                            toast.error(
                              'WhatsApp Number and CET Bucket are required for CET students.'
                            );
                            return;
                          }
                        }
                        setWizardStep(3);
                      }}
                    >
                      <span>Next: Concession</span>
                      <ChevronRight className="w-4 h-4" />
                    </M3Button>
                  </div>
                </div>
              </div>
            )}

            {wizardStep === 3 && (
              <div className="space-y-5">
                <div>
                  <h2 className="text-base font-bold text-on-surface">Financial Concession</h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Apply an optional scholarship or fee discount before completing admission.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/50 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Student Name</span>
                    <strong className="text-on-surface">
                      {getValues('firstName')} {getValues('lastName')}
                    </strong>
                  </div>
                  {selectedClass && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-on-surface-variant">Course Fee</span>
                        <strong className="text-on-surface tabular-nums">
                          {formatCurrency(baseFee)}
                        </strong>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-outline-variant/45">
                        <span className="text-on-surface-variant font-semibold">Net Payable</span>
                        <strong className="text-primary text-sm tabular-nums">
                          {formatCurrency(netPayable)}
                        </strong>
                      </div>
                    </>
                  )}
                </div>

                <div className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                      Concession Type
                    </label>
                    <select
                      value={concessionType}
                      onChange={(e) => {
                        setConcessionType(e.target.value as 'NONE' | 'PERCENTAGE' | 'FLAT');
                        setConcessionValue(0);
                      }}
                      className={INPUT_BASE}
                    >
                      <option value="NONE">No Concession</option>
                      <option value="PERCENTAGE">Percentage (%)</option>
                      <option value="FLAT">Flat Amount (₹)</option>
                    </select>
                  </div>

                  {concessionType !== 'NONE' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          {concessionType === 'PERCENTAGE' ? 'Discount (%)' : 'Discount Amount (₹)'}
                        </label>
                        <input
                          type="number"
                          value={concessionValue || ''}
                          onChange={(e) => setConcessionValue(parseFloat(e.target.value) || 0)}
                          placeholder={concessionType === 'PERCENTAGE' ? 'e.g. 10' : 'e.g. 5000'}
                          className={INPUT_BASE}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                          Reason (optional)
                        </label>
                        <input
                          value={concessionReason}
                          onChange={(e) => setConcessionReason(e.target.value)}
                          placeholder="e.g. Merit Scholarship"
                          className={INPUT_BASE}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row sm:justify-between gap-2.5 pt-4 border-t border-outline-variant/50">
                  <M3Button variant="outlined" type="button" onClick={() => setWizardStep(2)}>
                    <ChevronLeft className="w-4 h-4" />
                    <span>Back</span>
                  </M3Button>
                  <M3Button
                    variant="filled"
                    type="button"
                    disabled={
                      admissionMutation.isPending || (concessionType !== 'NONE' && concessionValue <= 0)
                    }
                    onClick={() => admissionMutation.mutate(getValues())}
                  >
                    <span>
                      {admissionMutation.isPending ? 'Finalizing Admission...' : 'Complete Admission'}
                    </span>
                  </M3Button>
                </div>
              </div>
            )}

            {wizardStep === 4 && (
              <div className="py-8 text-center space-y-5">
                <div className="w-16 h-16 rounded-full bg-tertiary-container text-on-tertiary-container flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-xl font-bold text-on-surface">Admission Successful</h2>
                  <p className="text-sm text-on-surface-variant">
                    <strong className="text-on-surface">
                      {getValues('firstName')} {getValues('lastName')}
                    </strong>{' '}
                    has been admitted into the system.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  {createdStudentId && (
                    <M3Button
                      variant="filled"
                      onClick={() => window.open(`/students/${createdStudentId}/print`, '_blank')}
                    >
                      <Printer className="w-4 h-4" />
                      <span>Print Admission Form</span>
                    </M3Button>
                  )}
                  <M3Button variant="tonal" onClick={() => navigate('/students')}>
                    Go to Students List
                  </M3Button>
                  <M3Button
                    variant="outlined"
                    onClick={() => {
                      reset();
                      setSelectedClassId('');
                      setConcessionType('NONE');
                      setConcessionValue(0);
                      setConcessionReason('');
                      setCreatedStudentId(null);
                      setWizardStep(1);
                    }}
                  >
                    New Admission
                  </M3Button>
                </div>
              </div>
            )}
          </M3Card>
        </div>

        {/* Sticky Right Summary Card */}
        <div className="lg:col-span-4 lg:sticky lg:top-4">
          <M3Card variant="elevated" className="p-5 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
              Admission Summary
            </h3>

            <div className="space-y-3.5">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase text-on-surface-variant">Student</div>
                  <div className="text-sm font-bold text-on-surface truncate">
                    {watchedFirstName || watchedLastName
                      ? `${watchedFirstName ?? ''} ${watchedLastName ?? ''}`.trim()
                      : '—'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-tertiary-container text-on-tertiary-container flex items-center justify-center shrink-0">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase text-on-surface-variant">Course</div>
                  <div className="text-sm font-bold text-on-surface truncate">
                    {selectedClass ? templateLabel(selectedClass) : 'Not Selected'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
                  <Tag className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase text-on-surface-variant">
                    Concession
                  </div>
                  <div className="text-sm font-bold text-on-surface truncate">
                    {concessionType === 'NONE'
                      ? 'None'
                      : concessionType === 'PERCENTAGE'
                      ? `${concessionValue || 0}% Off`
                      : `${formatCurrency(concessionValue || 0)} Flat`}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/50 text-xs text-on-surface-variant space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-primary">
                <Info className="w-3.5 h-3.5" />
                <span>Note</span>
              </div>
              <p className="leading-relaxed">
                Student record and fee ledger entries are created automatically once finalized.
              </p>
            </div>
          </M3Card>
        </div>
      </div>
    </div>
  );
}
