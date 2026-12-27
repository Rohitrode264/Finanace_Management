import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Eye, EyeOff, Lock, ShieldAlert, X } from 'lucide-react';
import { M3Button } from '../m3/M3Components';
import { useSecureTabsStore } from '../../store/secureTabsStore';
import { useAuthStore } from '../../store/authStore';

interface SecureTabUnlockProps {
  /** If true renders as a full-page block (for direct URL access). If false, renders as a modal overlay. */
  fullPage?: boolean;
  onClose?: () => void;
}

export function SecureTabUnlock({ fullPage = false, onClose }: SecureTabUnlockProps) {
  const unlock = useSecureTabsStore((s) => s.unlock);
  const user = useAuthStore((s) => s.user);
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 90);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (fullPage || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullPage, onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!password || loading) return;
    setLoading(true);
    const ok = await unlock(password);
    setLoading(false);
    if (ok) {
      onClose?.();
    } else {
      setError('Incorrect password. Please try again.');
      setShakeKey((k) => k + 1);
      setPassword('');
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }

  const card = (
    <motion.div
      initial={{ opacity: 0, scale: 0.96, y: 10 }}
      animate={{
        opacity: 1,
        scale: 1,
        y: 0,
        x: shakeKey > 0 ? [0, -8, 8, -6, 6, -3, 3, 0] : 0,
      }}
      exit={{ opacity: 0, scale: 0.96, y: 8 }}
      transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
      onClick={(e) => e.stopPropagation()}
      className="relative w-full max-w-[400px] rounded-3xl bg-surface-container-lowest border border-outline-variant/75 shadow-[0_20px_60px_rgba(16,24,40,0.18)] p-7 sm:p-8"
    >
      {!fullPage && onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close unlock dialog"
          className="absolute right-4 top-4 w-8 h-8 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      <div className="flex flex-col items-center text-center">
        <div className="w-14 h-14 rounded-2xl bg-primary-container text-on-primary-container flex items-center justify-center mb-5 shadow-2xs">
          <Lock className="w-6 h-6" strokeWidth={2} />
        </div>

        <h2 className="text-lg font-bold text-on-surface tracking-tight">
          Restricted Access
        </h2>
        <p className="text-xs text-on-surface-variant mt-1.5 leading-relaxed max-w-[300px]">
          {user?.name
            ? `Verify the password for ${user.name} (${user.email}) to unlock financial records.`
            : 'This section contains protected financial totals. Enter your password to continue.'}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-3.5">
        <div>
          <label htmlFor="secure-tab-password" className="block text-xs font-semibold text-on-surface-variant mb-1.5">
            Account Password
          </label>
          <div className="relative">
            <input
              id="secure-tab-password"
              ref={inputRef}
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="Enter your password"
              autoComplete="current-password"
              className={`w-full h-11 pl-3.5 pr-10 rounded-xl bg-surface-container border text-sm text-on-surface placeholder:text-on-surface-variant/65 focus:outline-none focus:ring-2 transition-all ${
                error
                  ? 'border-error focus:border-error focus:ring-error/15'
                  : 'border-outline-variant focus:border-primary focus:ring-primary/15'
              }`}
            />
            <button
              type="button"
              onClick={() => setShowPw((v) => !v)}
              aria-label={showPw ? 'Hide password' : 'Show password'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-error-container/75 text-on-error-container text-xs font-medium"
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="pt-1 flex flex-col gap-2">
          <M3Button
            type="submit"
            variant="filled"
            size="md"
            fullWidth
            disabled={!password || loading}
          >
            {loading ? (
              <>
                <span className="w-4 h-4 rounded-full border-2 border-on-primary/35 border-t-on-primary animate-spin" />
                <span>Verifying...</span>
              </>
            ) : (
              'Unlock Section'
            )}
          </M3Button>

          {!fullPage && onClose && (
            <M3Button type="button" variant="text" size="sm" fullWidth onClick={onClose}>
              Cancel
            </M3Button>
          )}
        </div>
      </form>
    </motion.div>
  );

  if (fullPage) {
    return (
      <div className="min-h-[calc(100vh-88px)] flex items-center justify-center px-4 py-10 bg-surface">
        {card}
      </div>
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
      onClick={() => onClose?.()}
    >
      {card}
    </div>,
    document.body
  );
}
