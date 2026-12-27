import { type InputHTMLAttributes, type ReactNode, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { type UseFormRegisterReturn, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, Moon, ShieldCheck, Sun } from 'lucide-react';
import toast from 'react-hot-toast';
import { authService } from '../../api/services/auth.service';
import { useAuthStore } from '../../store/authStore';
import { useThemeStore } from '../../store/themeStore';
import { M3Button } from '../../components/m3/M3Components';

const loginSchema = z.object({
    email: z.string().email('Enter a valid email address'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
});

type LoginFormData = z.infer<typeof loginSchema>;

interface OutlinedFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'name'> {
    id: string;
    label: string;
    error?: string;
    registration: UseFormRegisterReturn;
    trailing?: ReactNode;
}

/** Pure Material Design 3 outlined text field with notched floating label. */
function OutlinedField({
    id,
    label,
    error,
    registration,
    trailing,
    className = '',
    ...inputProps
}: OutlinedFieldProps) {
    return (
        <div>
            <div className="relative">
                <input
                    id={id}
                    placeholder=" "
                    aria-invalid={!!error}
                    {...registration}
                    {...inputProps}
                    className={`peer w-full h-14 pl-4 pt-0.5 rounded-xl bg-transparent text-[15px] text-on-surface border outline-none transition-[border-color,box-shadow] duration-150 [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_var(--md-sys-color-surface-container-lowest)] [&:-webkit-autofill]:[-webkit-text-fill-color:var(--md-sys-color-on-surface)] ${
                        trailing ? 'pr-12' : 'pr-4'
                    } ${
                        error
                            ? 'border-error focus:border-error focus:ring-1 focus:ring-error'
                            : 'border-outline/85 hover:border-on-surface focus:border-primary focus:ring-1 focus:ring-primary'
                    } ${className}`}
                />
                <label
                    htmlFor={id}
                    className={`pointer-events-none absolute left-3 px-1.5 bg-surface-container-lowest transition-all duration-150 ease-[cubic-bezier(0.2,0,0,1)] top-1/2 -translate-y-1/2 text-[15px] peer-focus:top-0 peer-focus:-translate-y-1/2 peer-focus:text-xs peer-focus:font-medium peer-[:not(:placeholder-shown)]:top-0 peer-[:not(:placeholder-shown)]:-translate-y-1/2 peer-[:not(:placeholder-shown)]:text-xs peer-[:not(:placeholder-shown)]:font-medium peer-autofill:top-0 peer-autofill:-translate-y-1/2 peer-autofill:text-xs peer-autofill:font-medium ${
                        error ? 'text-error' : 'text-on-surface-variant peer-focus:text-primary'
                    }`}
                >
                    {label}
                </label>
                {trailing}
            </div>
            {error && (
                <p role="alert" className="mt-1.5 px-1 text-xs font-medium text-error flex items-center gap-1.5">
                    <AlertCircle size={13} className="shrink-0" />
                    <span>{error}</span>
                </p>
            )}
        </div>
    );
}

/** Static Material Design sculptural ripple & folded tonal paper composition. */
function StaticMaterialRipples() {
    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden select-none">
            {/* Subtle top-right architectural dot anchor */}
            <svg
                viewBox="0 0 80 64"
                className="absolute top-6 right-6 w-16 h-12 text-outline-variant/80"
                fill="currentColor"
            >
                {[0, 1, 2, 3, 4].map((col) =>
                    [0, 1, 2, 3].map((row) => (
                        <circle
                            key={`${col}-${row}`}
                            cx={8 + col * 16}
                            cy={8 + row * 16}
                            r="1.5"
                            opacity={0.55 - col * 0.08}
                        />
                    ))
                )}
            </svg>

            {/* Layered static Material ink ripples + folded tonal plane */}
            <svg
                viewBox="0 0 380 380"
                fill="none"
                className="absolute -right-24 -bottom-24 w-[340px] h-[340px] sm:w-[380px] sm:h-[380px]"
            >
                <defs>
                    <radialGradient id="m3-ripple-outer" cx="50%" cy="50%" r="50%">
                        <stop offset="35%" stopColor="var(--md-sys-color-primary)" stopOpacity="0" />
                        <stop offset="68%" stopColor="var(--md-sys-color-primary)" stopOpacity="0.06" />
                        <stop offset="82%" stopColor="var(--md-sys-color-tertiary)" stopOpacity="0.09" />
                        <stop offset="100%" stopColor="var(--md-sys-color-tertiary)" stopOpacity="0" />
                    </radialGradient>

                    <radialGradient id="m3-ripple-mid" cx="50%" cy="50%" r="50%">
                        <stop offset="30%" stopColor="var(--md-sys-color-primary)" stopOpacity="0" />
                        <stop offset="72%" stopColor="var(--md-sys-color-primary)" stopOpacity="0.11" />
                        <stop offset="88%" stopColor="var(--md-sys-color-primary)" stopOpacity="0.16" />
                        <stop offset="100%" stopColor="var(--md-sys-color-primary)" stopOpacity="0" />
                    </radialGradient>

                    <radialGradient id="m3-ripple-core" cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor="var(--md-sys-color-primary)" stopOpacity="0.22" />
                        <stop offset="65%" stopColor="var(--md-sys-color-primary)" stopOpacity="0.11" />
                        <stop offset="100%" stopColor="var(--md-sys-color-primary)" stopOpacity="0" />
                    </radialGradient>

                    <linearGradient id="m3-vellum-fold" x1="40" y1="340" x2="320" y2="60" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="var(--md-sys-color-primary)" stopOpacity="0.14" />
                        <stop offset="55%" stopColor="var(--md-sys-color-primary-container)" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="var(--md-sys-color-surface-container-lowest)" stopOpacity="0" />
                    </linearGradient>

                    <linearGradient id="m3-crest-highlight" x1="70" y1="240" x2="260" y2="70" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="var(--md-sys-color-primary)" stopOpacity="0" />
                        <stop offset="45%" stopColor="var(--md-sys-color-primary)" stopOpacity="0.32" />
                        <stop offset="100%" stopColor="var(--md-sys-color-tertiary)" stopOpacity="0" />
                    </linearGradient>
                </defs>

                {/* Outermost feathered ripple */}
                <circle cx="220" cy="220" r="185" fill="url(#m3-ripple-outer)" />

                {/* Mid feathered ripple */}
                <circle cx="220" cy="220" r="134" fill="url(#m3-ripple-mid)" />

                {/* Sweeping translucent folded paper plane intersecting the waves */}
                <path
                    d="M 18 350 C 56 225, 165 102, 345 48 L 378 378 Z"
                    fill="url(#m3-vellum-fold)"
                />

                {/* Inner luminous core */}
                <circle cx="220" cy="220" r="82" fill="url(#m3-ripple-core)" />

                {/* Delicate specular arc catch along the ripple crest */}
                <path
                    d="M 92 248 A 134 134 0 0 1 248 89"
                    stroke="url(#m3-crest-highlight)"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                />
                <path
                    d="M 134 252 A 92 92 0 0 1 252 134"
                    stroke="url(#m3-crest-highlight)"
                    strokeWidth="1.25"
                    strokeLinecap="round"
                />
            </svg>
        </div>
    );
}

export function LoginPage() {
    const [showPassword, setShowPassword] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [loginError, setLoginError] = useState<string | null>(null);
    const navigate = useNavigate();
    const { setAuth, isAuthenticated, isTokenExpired, logout } = useAuthStore();
    const { theme, toggle, applyTheme } = useThemeStore();

    useEffect(() => {
        applyTheme();
    }, [applyTheme]);

    useEffect(() => {
        if (isAuthenticated) {
            if (isTokenExpired()) {
                logout();
            } else {
                navigate('/dashboard', { replace: true });
            }
        }
    }, [isAuthenticated, isTokenExpired, logout, navigate]);

    const {
        register,
        handleSubmit,
        formState: { errors },
    } = useForm<LoginFormData>({ resolver: zodResolver(loginSchema) });

    const onSubmit = async (data: LoginFormData) => {
        setIsLoading(true);
        setLoginError(null);
        try {
            const response = await authService.login(data.email, data.password);
            const { accessToken, user, permissions } = response.data.data;
            setAuth(accessToken, user, permissions);
            toast.success(`Welcome back, ${user.name}!`);
        } catch (err: unknown) {
            const error = err as { response?: { status: number; data?: { error?: string } } };
            const msg = error.response?.data?.error || 'Invalid email or password.';
            setLoginError(msg);
            toast.error(msg);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="relative min-h-dvh w-full bg-surface text-on-surface flex flex-col justify-center px-4 py-8 sm:px-6 overflow-x-clip">
            {/* Whisper-subtle radial illumination */}
            <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[960px] h-[520px] rounded-full bg-primary/[0.045] blur-3xl" />
            </div>

            <div className="relative z-10 w-full max-w-[900px] mx-auto">
                {/* Grid-aligned Top Bar */}
                <div className="flex items-center justify-end mb-3 px-1">
                    <button
                        type="button"
                        onClick={toggle}
                        title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
                        aria-label="Toggle color theme"
                        className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-surface-container-lowest/90 border border-outline-variant/75 text-xs font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
                    >
                        {theme === 'light' ? <Moon size={13} /> : <Sun size={13} />}
                        <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
                    </button>
                </div>

                {/* Static Editorial Google M3 Two-Tone Surface Card */}
                <main className="relative overflow-hidden rounded-[28px] bg-surface-container-lowest border border-outline-variant/75 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_16px_44px_rgba(16,24,40,0.06)]">
                    {/* Top loading bar (only shown while submitting) */}
                    <div className="h-[3px] w-full bg-transparent overflow-hidden">
                        {isLoading && <div className="h-full w-full bg-primary/80 animate-pulse" />}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12">
                        {/* Left Editorial Panel — Static Layered Material Ripples */}
                        <div className="md:col-span-5 relative overflow-hidden bg-surface-container-low/85 border-b md:border-b-0 md:border-r border-outline-variant/55 p-6 sm:p-8 md:p-10 flex flex-col justify-between">
                            <StaticMaterialRipples />

                            <div className="relative z-10">
                                {/* Brand Identity */}
                                <div className="flex items-center gap-3 mb-6 md:mb-8">
                                    <div className="w-10 h-10 rounded-xl overflow-hidden bg-white border border-outline-variant/60 shrink-0 shadow-2xs">
                                        <img
                                            src="/images/logo_red.jpg"
                                            alt="New Career Point logo"
                                            className="w-full h-full object-cover"
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-[14px] font-semibold tracking-[-0.01em] text-on-surface leading-tight truncate">
                                            New Career Point
                                        </p>
                                        <p className="text-xs font-medium text-on-surface-variant mt-0.5 truncate">
                                            Finance
                                        </p>
                                    </div>
                                </div>

                                <h1 className="text-[28px] sm:text-[34px] font-normal tracking-[-0.03em] text-on-surface leading-[1.12]">
                                    Sign in
                                </h1>
                                <p className="mt-2.5 text-[15px] text-on-surface-variant leading-relaxed">
                                    to continue to NCP Finance
                                </p>
                            </div>

                            {/* Restrained Workspace Context */}
                            <div className="hidden md:flex relative z-10 flex-col gap-2.5 mt-12 pt-5 border-t border-outline-variant/50">
                                <p className="text-xs font-medium text-on-surface">
                                    Collections · Student Ledgers · Receipts
                                </p>
                                <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                                    <ShieldCheck size={14} className="text-primary shrink-0" />
                                    <span>Role-based staff access</span>
                                </div>
                            </div>
                        </div>

                        {/* Right Form Panel — M3 Surface Container Lowest */}
                        <div className="md:col-span-7 p-6 sm:p-8 md:p-11 flex flex-col justify-center">
                            <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
                                {loginError && (
                                    <div
                                        role="alert"
                                        className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-error-container/75 text-on-error-container text-[13px] font-medium"
                                    >
                                        <AlertCircle size={17} className="shrink-0 mt-0.5 text-error" />
                                        <span>{loginError}</span>
                                    </div>
                                )}

                                <OutlinedField
                                    id="login-email"
                                    type="email"
                                    label="Email address"
                                    autoComplete="email"
                                    autoFocus
                                    error={errors.email?.message}
                                    registration={register('email')}
                                />

                                <OutlinedField
                                    id="login-password"
                                    type={showPassword ? 'text' : 'password'}
                                    label="Password"
                                    autoComplete="current-password"
                                    error={errors.password?.message}
                                    registration={register('password')}
                                    trailing={
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword((prev) => !prev)}
                                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                                            title={showPassword ? 'Hide password' : 'Show password'}
                                            className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
                                        >
                                            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                        </button>
                                    }
                                />

                                <div className="pt-3 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
                                    <Link
                                        to="/forgot-password"
                                        className="inline-flex items-center justify-center sm:justify-start h-10 px-3 sm:-ml-3 rounded-full text-sm font-medium text-primary hover:bg-primary/8 transition-colors"
                                    >
                                        Forgot password?
                                    </Link>

                                    <M3Button
                                        type="submit"
                                        variant="filled"
                                        size="md"
                                        disabled={isLoading}
                                        className="group w-full sm:w-auto sm:min-w-[128px] px-6"
                                    >
                                        {isLoading ? (
                                            <>
                                                <Loader2 size={16} className="animate-spin" />
                                                <span>Signing in…</span>
                                            </>
                                        ) : (
                                            <>
                                                <span>Sign in</span>
                                                <ArrowRight
                                                    size={16}
                                                    className="transition-transform duration-200 group-hover:translate-x-0.5"
                                                />
                                            </>
                                        )}
                                    </M3Button>
                                </div>
                            </form>
                        </div>
                    </div>
                </main>
            </div>
        </div>
    );
}
