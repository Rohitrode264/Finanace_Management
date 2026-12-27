import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface M3ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'filled' | 'tonal' | 'outlined' | 'text' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
}

export const M3Button: React.FC<M3ButtonProps> = ({
  variant = 'filled',
  size = 'md',
  fullWidth = false,
  className = '',
  children,
  ...props
}) => {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold rounded-full whitespace-nowrap transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-[0.96] disabled:opacity-50 disabled:pointer-events-none select-none cursor-pointer';

  const sizes = {
    sm: 'min-h-[38px] px-4 text-xs',
    md: 'min-h-[44px] px-5 text-sm',
    lg: 'min-h-[52px] px-6 text-base',
  };

  const variants = {
    filled: 'bg-primary text-on-primary shadow-sm hover:brightness-110',
    tonal: 'bg-secondary-container text-on-secondary-container hover:brightness-95',
    outlined: 'border border-outline text-primary bg-transparent hover:bg-primary/8',
    text: 'text-primary bg-transparent hover:bg-primary/8',
    danger: 'bg-error text-on-error shadow-sm hover:brightness-110',
  };

  return (
    <button
      className={`${base} ${sizes[size]} ${variants[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};

interface M3CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'elevated' | 'filled' | 'outlined' | 'tonal';
}

export const M3Card: React.FC<M3CardProps> = ({
  variant = 'elevated',
  className = '',
  children,
  ...props
}) => {
  const variants = {
    elevated:
      'bg-surface-container-lowest border border-outline-variant/55 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_4px_12px_rgba(16,24,40,0.03)]',
    filled: 'bg-surface-container border border-transparent',
    outlined: 'bg-surface-container-lowest border border-outline-variant/85',
    tonal: 'bg-primary-container/45 border border-primary/15 text-on-surface',
  };

  return (
    <div className={`rounded-2xl transition-all duration-200 ${variants[variant]} ${className}`} {...props}>
      {children}
    </div>
  );
};

interface M3MetricCardProps {
  label: string;
  value: React.ReactNode;
  caption?: string;
  icon: React.ElementType;
  tone?: 'neutral' | 'primary' | 'danger';
  badge?: string;
  onClick?: () => void;
  trailing?: React.ReactNode;
}

export const M3MetricCard: React.FC<M3MetricCardProps> = ({
  label,
  value,
  caption,
  icon: Icon,
  tone = 'neutral',
  badge,
  onClick,
  trailing,
}) => {
  const iconBoxCls =
    tone === 'primary'
      ? 'bg-primary text-on-primary'
      : tone === 'danger'
      ? 'bg-error-container text-on-error-container'
      : 'bg-surface-container text-on-surface-variant';

  const cardVariant = tone === 'primary' ? 'tonal' : 'elevated';

  return (
    <M3Card
      variant={cardVariant}
      onClick={onClick}
      className={`px-4 py-3.5 flex flex-col justify-between gap-2 ${
        onClick
          ? 'cursor-pointer hover:shadow-[0_4px_14px_rgba(16,24,40,0.06)] hover:border-primary/40 active:scale-[0.99]'
          : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-on-surface-variant truncate">
          {label}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          {badge && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-container-lowest/80 text-on-surface-variant">
              {badge}
            </span>
          )}
          <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${iconBoxCls}`}>
            <Icon className="w-3.5 h-3.5" strokeWidth={2} />
          </div>
        </div>
      </div>

      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div
            className={`text-xl sm:text-[22px] font-bold tracking-tight leading-tight tabular-nums truncate ${
              tone === 'danger' ? 'text-error' : 'text-on-surface'
            }`}
          >
            {value}
          </div>
          {caption && (
            <p className="text-[11px] text-on-surface-variant mt-0.5 truncate">
              {caption}
            </p>
          )}
        </div>
        {trailing}
      </div>
    </M3Card>
  );
};

interface M3ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
}

export const M3Chip: React.FC<M3ChipProps> = ({ selected = false, className = '', children, ...props }) => {
  return (
    <button
      type="button"
      className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl text-xs font-semibold transition-all duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-[0.95] cursor-pointer select-none ${
        selected
          ? 'bg-secondary-container text-on-secondary-container border border-transparent shadow-2xs'
          : 'bg-surface border border-outline-variant text-on-surface-variant hover:bg-surface-container'
      } ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};

interface M3BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export const M3BottomSheet: React.FC<M3BottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  children,
}) => {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragStartY = useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      const raf = requestAnimationFrame(() => {
        setRendered(true);
        setClosing(false);
        setDragY(0);
        setIsDragging(false);
      });
      return () => cancelAnimationFrame(raf);
    }
    if (rendered) {
      const raf = requestAnimationFrame(() => setClosing(true));
      const timer = window.setTimeout(() => {
        setRendered(false);
        setClosing(false);
        setDragY(0);
      }, 220);
      return () => {
        cancelAnimationFrame(raf);
        window.clearTimeout(timer);
      };
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!rendered) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [rendered, onClose]);

  if (!rendered) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-[2px] transition-opacity duration-200 ${
        closing ? 'opacity-0' : 'opacity-100'
      }`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          transform: closing ? 'translateY(100%)' : `translateY(${dragY}px)`,
          transition: isDragging ? 'none' : 'transform 280ms cubic-bezier(0.22, 1.15, 0.36, 1)',
        }}
        className="w-full sm:max-w-lg bg-surface-container-lowest rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl max-h-[88vh] overflow-y-auto"
      >
        <div
          className="sm:hidden w-full py-1.5 -mt-2 mb-2 flex justify-center touch-none cursor-grab"
          onTouchStart={(e) => {
            dragStartY.current = e.touches[0].clientY;
            setIsDragging(true);
          }}
          onTouchMove={(e) => {
            if (dragStartY.current === null) return;
            const delta = e.touches[0].clientY - dragStartY.current;
            setDragY(delta >= 0 ? delta : -Math.pow(Math.abs(delta), 0.72));
          }}
          onTouchEnd={() => {
            setIsDragging(false);
            dragStartY.current = null;
            if (dragY > 90) onClose();
            else setDragY(0);
          }}
        >
          <div className="w-10 h-1 rounded-full bg-outline-variant" />
        </div>

        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-on-surface">{title}</h3>
            {subtitle && <p className="text-xs text-on-surface-variant mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
};
