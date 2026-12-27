import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { ArrowLeft, BookOpen, Save } from 'lucide-react';
import { M3Button, M3Card } from '../../components/m3/M3Components';
import { useTopBarStore } from '../../store/topBarStore';
import { studentsService } from '../../api/services/students.service';
import type { Student } from '../../types';

const studentSchema = z.object({
  firstName: z.string().min(1, 'First name required').max(100),
  lastName: z.string().min(1, 'Last name required').max(100),
  dob: z.string().optional(),
  phone: z.string().min(10, "Father's phone must be 10 digits"),
  alternatePhone: z.string().optional(),
  motherPhone: z.string().min(10, "Mother's phone must be 10 digits").optional().or(z.literal('')),
  email: z.string().email('Invalid email format').optional().or(z.literal('')),
  fatherName: z.string().min(1, "Father's name required").max(100),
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

export function EditStudentPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const setTopBar = useTopBarStore((s) => s.setConfig);
  const resetTopBar = useTopBarStore((s) => s.reset);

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

  const { data: studentRes, isLoading } = useQuery({
    queryKey: ['student', id],
    queryFn: () => studentsService.getById(id!),
    enabled: Boolean(id),
  });
  const student = studentRes?.data?.data;

  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
    trigger,
    getValues,
  } = useForm<StudentForm>({
    resolver: zodResolver(studentSchema),
  });

  const isCET = Boolean(
    student?.currentEnrollment?.className?.toUpperCase().includes('CET') || student?.cetBucket
  );

  useEffect(() => {
    if (!student) return;
    reset({
      firstName: student.firstName,
      lastName: student.lastName,
      dob: student.dob || '',
      phone: student.phone,
      alternatePhone: student.alternatePhone || '',
      motherPhone: student.motherPhone || '',
      email: student.email || '',
      fatherName: student.fatherName,
      motherName: student.motherName || '',
      whatsappNumber: student.whatsappNumber || '',
      cetBucket: student.cetBucket,
      schoolName: student.schoolName || '',
      bloodGroup: student.bloodGroup || '',
      address: {
        street: student.address?.street || '',
        city: student.address?.city || '',
        state: student.address?.state || '',
        zipCode: student.address?.zipCode || '',
      },
      history: {
        previousSchool: student.history?.previousSchool || '',
        percentage: student.history?.percentage || '',
        yearPassout: student.history?.yearPassout || '',
        extraNote: student.history?.extraNote || '',
      },
    });
  }, [student, reset]);

  const updateMutation = useMutation({
    mutationFn: async (studentData: StudentForm) => {
      const formattedData: Partial<Student> = {
        firstName: studentData.firstName,
        lastName: studentData.lastName,
        dob: studentData.dob || undefined,
        phone: studentData.phone.trim(),
        alternatePhone: studentData.alternatePhone,
        motherPhone: studentData.motherPhone ? studentData.motherPhone.trim() : '',
        email: studentData.email || undefined,
        fatherName: studentData.fatherName,
        motherName: studentData.motherName,
        schoolName: studentData.schoolName,
        bloodGroup: studentData.bloodGroup,
        address: studentData.address,
        history: studentData.history,
        whatsappNumber: studentData.whatsappNumber ? studentData.whatsappNumber.trim() : '',
        cetBucket:
          studentData.cetBucket === 'PCM' || studentData.cetBucket === 'PCB'
            ? studentData.cetBucket
            : undefined,
      };
      await studentsService.update(id!, formattedData);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['students'] });
      qc.invalidateQueries({ queryKey: ['student', id] });
      toast.success('Student details updated successfully');
      navigate('/students');
    },
    onError: (err: unknown) => toast.error(getApiErrorMessage(err, 'Failed to update student details')),
  });

  useEffect(() => {
    setTopBar({
      title: 'Edit Student Profile',
      subtitle: student
        ? `${student.firstName} ${student.lastName} · ${student.admissionNumber}`
        : 'Loading student details...',
      actions: (
        <M3Button variant="outlined" size="sm" onClick={() => navigate('/students')}>
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Students</span>
        </M3Button>
      ),
    });
  }, [setTopBar, student, navigate]);

  useEffect(() => {
    return () => resetTopBar();
  }, [resetTopBar]);

  if (isLoading || !student) {
    return (
      <div className="max-w-4xl mx-auto space-y-4">
        <div className="h-96 rounded-3xl bg-surface-container animate-pulse" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <M3Card variant="elevated" className="p-5 sm:p-6">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (isCET) {
              await trigger(['whatsappNumber', 'cetBucket']);
              const whatsapp = getValues('whatsappNumber');
              const bucket = getValues('cetBucket');
              if (!whatsapp || !bucket) {
                toast.error('WhatsApp Number and CET Bucket are required for CET students.');
                return;
              }
            }
            handleSubmit((data) => updateMutation.mutate(data))(e);
          }}
          className="space-y-6"
        >
          {/* Student Identity */}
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
                  value={student.admissionNumber}
                  readOnly
                  className="w-full h-10 px-3.5 rounded-xl bg-surface-container-low border border-outline-variant/60 text-sm font-mono font-semibold text-on-surface-variant cursor-not-allowed"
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
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Blood Group
                </label>
                <input {...register('bloodGroup')} placeholder="e.g. O+" className={INPUT_BASE} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Email
                </label>
                <input
                  {...register('email')}
                  placeholder="student@example.com"
                  className={`${INPUT_BASE} ${errors.email ? 'border-error' : ''}`}
                />
                {errors.email && <p className="text-xs text-error mt-1">{errors.email.message}</p>}
              </div>
            </div>
          </div>

          {/* Family & Contacts */}
          <div className="space-y-3 pt-4 border-t border-outline-variant/45">
            <div className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
              Family &amp; Contacts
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
                {errors.phone && <p className="text-xs text-error mt-1">{errors.phone.message}</p>}
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Mother&apos;s Name
                </label>
                <input {...register('motherName')} placeholder="Mother's full name" className={INPUT_BASE} />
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
                  Alternate Phone
                </label>
                <input
                  {...register('alternatePhone')}
                  inputMode="numeric"
                  placeholder="Auxiliary contact number"
                  className={INPUT_BASE}
                />
              </div>
            </div>
          </div>

          {/* School & Location */}
          <div className="space-y-3 pt-4 border-t border-outline-variant/45">
            <div className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
              School, Location &amp; Notes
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
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Notes
                </label>
                <input
                  {...register('history.extraNote')}
                  placeholder="Any additional notes"
                  className={INPUT_BASE}
                />
              </div>
            </div>
          </div>

          {/* Learning Portal Access */}
          {isCET && (
            <div className="rounded-2xl border border-primary/35 overflow-hidden bg-surface-container-lowest">
              <div className="p-4 bg-primary-container/45 border-b border-primary/20 flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-sm font-bold text-on-surface">
                    Learning Portal Access (CET)
                  </div>
                  <p className="text-xs text-on-surface-variant mt-0.5 leading-relaxed">
                    Used for OTP-based login and subject course allocation on the NCP Learning Portal.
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

          {/* Footer Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-outline-variant/50">
            <M3Button variant="outlined" type="button" onClick={() => navigate('/students')}>
              Cancel
            </M3Button>
            <M3Button variant="filled" type="submit" disabled={updateMutation.isPending}>
              <Save className="w-4 h-4" />
              <span>{updateMutation.isPending ? 'Saving...' : 'Save Changes'}</span>
            </M3Button>
          </div>
        </form>
      </M3Card>
    </div>
  );
}
