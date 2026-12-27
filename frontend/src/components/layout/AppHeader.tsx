import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, LogOut, Menu, Moon, Settings, Sun, User } from 'lucide-react';
import { useThemeStore } from '../../store/themeStore';
import { useAuthStore } from '../../store/authStore';
import { NotificationPanel } from './NotificationPanel';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  onMenuClick?: () => void;
}

export function AppHeader({ title, subtitle, actions, onMenuClick }: AppHeaderProps) {
  const { theme, toggle } = useThemeStore();
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const utilityPill = (
    <div className="relative inline-flex items-center gap-0.5 sm:gap-1 p-1 rounded-full bg-surface-container-lowest border border-outline-variant/80 shadow-[0_2px_10px_rgba(0,0,0,0.06)] shrink-0">
      <button
        type="button"
        onClick={() => setNotifOpen(true)}
        title="Activity & Notifications"
        aria-label="Activity & Notifications"
        className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-full hover:bg-surface-container active:bg-surface-container-high flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
      >
        <Bell size={15} className="sm:w-4 sm:h-4" />
        <span className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 w-1.5 h-1.5 rounded-full bg-primary ring-2 ring-surface-container-lowest" />
      </button>

      <button
        type="button"
        onClick={toggle}
        title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
        aria-label="Toggle theme"
        className="w-8 h-8 sm:w-9 sm:h-9 rounded-full hover:bg-surface-container active:bg-surface-container-high flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
      >
        {theme === 'light' ? <Moon size={15} className="sm:w-4 sm:h-4" /> : <Sun size={15} className="sm:w-4 sm:h-4" />}
      </button>

      <div className="w-px h-4 sm:h-5 bg-outline-variant/60 mx-0.5" />

      <button
        type="button"
        onClick={() => setDropdownOpen((v) => !v)}
        className="h-8 sm:h-9 pl-1 pr-1.5 sm:pr-2.5 rounded-full hover:bg-surface-container flex items-center gap-1.5 sm:gap-2 transition-colors cursor-pointer"
      >
        <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-primary text-on-primary flex items-center justify-center text-[11px] sm:text-xs font-bold shrink-0">
          {user?.name.charAt(0).toUpperCase()}
        </div>
        <span className="hidden lg:inline text-xs font-semibold text-on-surface max-w-[130px] truncate">
          {user?.name}
        </span>
        <ChevronDown
          size={12}
          className={`text-on-surface-variant transition-transform duration-200 ${
            dropdownOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {dropdownOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setDropdownOpen(false)}
          />
          <div className="absolute right-0 top-[calc(100%+8px)] w-60 rounded-2xl bg-surface-container-lowest border border-outline-variant shadow-lg z-50 overflow-hidden py-1.5">
            <div className="px-4 py-3 border-b border-outline-variant/50 flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-primary text-on-primary flex items-center justify-center text-sm font-bold shrink-0">
                {user?.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-on-surface truncate">
                  {user?.name}
                </div>
                <div className="text-xs text-on-surface-variant truncate">
                  {user?.email}
                </div>
              </div>
            </div>

            <div className="py-1">
              <button
                type="button"
                onClick={() => {
                  navigate('/settings');
                  setDropdownOpen(false);
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[13px] font-medium text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer text-left"
              >
                <User size={16} />
                <span>Profile</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  navigate('/settings');
                  setDropdownOpen(false);
                }}
                className="w-full px-4 py-2.5 flex items-center gap-3 text-[13px] font-medium text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer text-left"
              >
                <Settings size={16} />
                <span>Settings</span>
              </button>
            </div>

            <div className="h-px bg-outline-variant/50 my-1" />

            <button
              type="button"
              onClick={handleLogout}
              className="w-full px-4 py-2.5 flex items-center gap-3 text-[13px] font-medium text-error hover:bg-error-container/50 transition-colors cursor-pointer text-left"
            >
              <LogOut size={16} />
              <span>Sign out</span>
            </button>
          </div>
        </>
      )}
    </div>
  );

  return (
    <>
      <header className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 xl:px-8 pt-4 sm:pt-5 pb-2 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 shrink-0">
        {/* Top Row on Mobile/Tablet: [Menu + Title] on left, [Utility Pill] always pinned top-right */}
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            {onMenuClick && (
              <button
                type="button"
                onClick={onMenuClick}
                aria-label="Open navigation menu"
                className="lg:hidden w-9 h-9 rounded-full bg-surface-container-lowest border border-outline-variant/80 shadow-[0_2px_10px_rgba(0,0,0,0.06)] hover:bg-surface-container flex items-center justify-center text-on-surface-variant transition-colors cursor-pointer shrink-0"
              >
                <Menu size={17} />
              </button>
            )}

            <div className="min-w-0">
              <h1 className="text-[17px] sm:text-[22px] font-bold tracking-tight text-on-surface truncate leading-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden lg:block text-[13px] text-on-surface-variant truncate mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {/* Mobile/Tablet Pinned Top-Right Utility Pill */}
          <div className="lg:hidden shrink-0">{utilityPill}</div>
        </div>

        {/* Mobile/Tablet Subtitle & Page Actions Sub-Row */}
        {(subtitle || actions) && (
          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2.5">
            {subtitle && (
              <p className="lg:hidden text-xs text-on-surface-variant truncate">
                {subtitle}
              </p>
            )}

            {actions && (
              <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
                {actions}
              </div>
            )}

            {/* Desktop Utility Pill beside Page Actions */}
            <div className="hidden lg:block shrink-0">{utilityPill}</div>
          </div>
        )}

        {/* Desktop Utility Pill when no subtitle/actions exist */}
        {!subtitle && !actions && (
          <div className="hidden lg:block shrink-0">{utilityPill}</div>
        )}
      </header>

      <NotificationPanel open={notifOpen} onClose={() => setNotifOpen(false)} />
    </>
  );
}
