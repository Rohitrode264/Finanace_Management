import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  ArrowRightLeft,
  BarChart3,
  BookOpen,
  ClipboardList,
  CreditCard,
  Eye,
  GraduationCap,
  LayoutDashboard,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  School,
  Settings,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { usePermission } from '../../hooks/usePermission';
import { useAuthStore } from '../../store/authStore';
import { useSecureTabsStore } from '../../store/secureTabsStore';
import { SecureTabUnlock } from '../ui/SecureTabUnlock';

interface NavItem {
  label: string;
  shortLabel?: string;
  icon: React.ElementType;
  path: string;
  permission: string | string[] | null;
  section: string;
  secure?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard, path: '/dashboard', permission: null, section: 'MAIN' },
  { label: 'Daily Admissions', shortLabel: 'Admit', icon: UserPlus, path: '/admissions', permission: 'VIEW_DAILY_ADMISSION', section: 'MAIN' },
  { label: 'Students', shortLabel: 'Students', icon: GraduationCap, path: '/students', permission: 'VIEW_STUDENT', section: 'ACADEMIC' },
  { label: 'Programs & Fees', shortLabel: 'Programs', icon: School, path: '/classes', permission: 'VIEW_CLASS', section: 'ACADEMIC' },
  { label: 'Enrollments', shortLabel: 'Enroll', icon: BookOpen, path: '/enrollments', permission: 'VIEW_ENROLLMENT', section: 'ACADEMIC' },
  { label: 'Collect Payment', shortLabel: 'Pay', icon: CreditCard, path: '/payments', permission: 'CREATE_PAYMENT', section: 'FINANCE' },
  { label: 'Ledger', shortLabel: 'Ledger', icon: ClipboardList, path: '/ledger', permission: 'VIEW_ENROLLMENT', section: 'FINANCE' },
  { label: 'Transactions', shortLabel: 'Txns', icon: ArrowRightLeft, path: '/transactions', permission: 'VIEW_REPORT', section: 'FINANCE', secure: true },
  { label: 'Reports', shortLabel: 'Reports', icon: BarChart3, path: '/reports', permission: 'VIEW_REPORT', section: 'FINANCE', secure: true },
  { label: 'Eagle Eye', shortLabel: 'Eagle', icon: Eye, path: '/eagle-eye', permission: 'VIEW_REPORT', section: 'FINANCE', secure: true },
  { label: 'Users', shortLabel: 'Users', icon: Users, path: '/users', permission: ['MANAGE_USERS', 'CREATE_USER'], section: 'ADMIN' },
  { label: 'Roles & RBAC', shortLabel: 'Roles', icon: ShieldCheck, path: '/rbac', permission: 'MANAGE_ROLES', section: 'ADMIN' },
  { label: 'Audit Logs', shortLabel: 'Audit', icon: ClipboardList, path: '/audit', permission: 'VIEW_AUDIT_LOG', section: 'ADMIN' },
  { label: 'Settings', shortLabel: 'Settings', icon: Settings, path: '/settings', permission: null, section: 'SYSTEM' },
];

const SECTIONS = [
  { key: 'MAIN', label: 'Overview' },
  { key: 'ACADEMIC', label: 'Academic' },
  { key: 'FINANCE', label: 'Finance' },
  { key: 'ADMIN', label: 'Administration' },
  { key: 'SYSTEM', label: 'System' },
];

const ROLE_DISPLAY: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  INCHARGE: 'Incharge',
  TEACHER: 'Teacher',
  RECEPTIONIST: 'Reception',
};

interface SidebarNavProps {
  collapsed: boolean;
  onCollapse: () => void;
  mobileOpen?: boolean;
  setMobileOpen?: (open: boolean) => void;
}

function NavItemLink({
  item,
  collapsed,
  setMobileOpen,
  onSecureClick,
}: {
  item: NavItem;
  collapsed: boolean;
  setMobileOpen?: (o: boolean) => void;
  onSecureClick?: () => void;
}) {
  const allowed = usePermission(item.permission);
  const unlocked = useSecureTabsStore((s) => s.unlocked);
  if (!allowed) return null;

  if (item.secure && !unlocked) {
    if (collapsed) {
      return (
        <button
          type="button"
          onClick={onSecureClick}
          title={`${item.label} (Locked)`}
          className="w-full py-1.5 flex flex-col items-center gap-1 text-on-surface-variant/55 hover:text-on-surface-variant cursor-pointer group"
        >
          <div className="w-14 h-8 rounded-full flex items-center justify-center group-hover:bg-surface-container transition-colors relative">
            <item.icon size={18} strokeWidth={1.75} />
            <Lock size={9} className="absolute top-1.5 right-3 opacity-80" />
          </div>
          <span className="text-[10.5px] font-medium leading-none truncate max-w-[70px]">
            {item.shortLabel ?? item.label}
          </span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={onSecureClick}
        className="w-full h-11 px-4 rounded-full flex items-center justify-between gap-3 text-on-surface-variant/60 hover:text-on-surface-variant hover:bg-surface-container/80 active:scale-[0.98] transition-all cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <item.icon size={18} strokeWidth={1.75} className="shrink-0" />
          <span className="text-[13.5px] font-medium truncate">{item.label}</span>
        </div>
        <span className="w-5 h-5 rounded-full bg-surface-container flex items-center justify-center shrink-0">
          <Lock size={10} />
        </span>
      </button>
    );
  }

  if (collapsed) {
    return (
      <NavLink
        to={item.path}
        onClick={() => setMobileOpen?.(false)}
        title={item.label}
        className={({ isActive }) =>
          `w-full py-1.5 flex flex-col items-center gap-1 transition-colors group ${
            isActive ? 'text-on-surface' : 'text-on-surface-variant hover:text-on-surface'
          }`
        }
      >
        {({ isActive }) => (
          <>
            <div
              className={`w-14 h-8 rounded-full flex items-center justify-center transition-colors ${
                isActive
                  ? 'bg-primary-container text-on-primary-container'
                  : 'group-hover:bg-surface-container'
              }`}
            >
              <item.icon size={18} strokeWidth={isActive ? 2.2 : 1.75} />
            </div>
            <span
              className={`text-[10.5px] leading-none truncate max-w-[70px] ${
                isActive ? 'font-semibold text-on-surface' : 'font-medium'
              }`}
            >
              {item.shortLabel ?? item.label}
            </span>
          </>
        )}
      </NavLink>
    );
  }

  return (
    <NavLink
      to={item.path}
      onClick={() => setMobileOpen?.(false)}
      className={({ isActive }) =>
        `w-full h-11 px-4 rounded-full flex items-center gap-3 text-[13.5px] transition-all active:scale-[0.98] ${
          isActive
            ? 'bg-primary-container text-on-primary-container font-semibold'
            : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface font-medium'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <item.icon size={18} strokeWidth={isActive ? 2.2 : 1.8} className="shrink-0" />
          <span className="truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  );
}

export function SidebarNav({ collapsed, onCollapse, mobileOpen, setMobileOpen }: SidebarNavProps) {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const roleLabel = user?.role ? ROLE_DISPLAY[user.role] ?? user.role : '';
  const [showUnlock, setShowUnlock] = useState(false);
  const unlocked = useSecureTabsStore((s) => s.unlocked);

  function handleSecureClick() {
    if (!unlocked) {
      setShowUnlock(true);
    }
  }

  return (
    <>
      {showUnlock && <SecureTabUnlock onClose={() => setShowUnlock(false)} />}

      <aside
        className={`fixed inset-y-0 left-0 z-[1000] lg:static lg:translate-x-0 lg:h-dvh flex flex-col shrink-0 overflow-hidden overscroll-contain bg-surface-container-lowest border-r border-outline-variant/65 rounded-r-3xl lg:rounded-none transition-[width,transform] duration-300 ease-[cubic-bezier(0.2,0,0,1)] will-change-transform ${
          collapsed ? 'w-[84px]' : 'w-[268px]'
        } ${mobileOpen ? 'translate-x-0 shadow-2xl pointer-events-auto' : '-translate-x-full pointer-events-none lg:pointer-events-auto lg:shadow-none'}`}
      >
        {/* ── M3 Drawer Header (Integrated Toggle, Zero Bottom Border Clutter) ── */}
        <div
          className={`h-16 px-4 flex items-center shrink-0 ${
            collapsed ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/images/logo_red.jpg"
                alt="NCP Logo"
                className="w-9 h-9 rounded-xl object-cover shrink-0 border border-outline-variant/50"
              />
              <div className="min-w-0">
                <div className="text-[13.5px] font-bold text-on-surface truncate leading-tight">
                  New Career Point
                </div>
                <div className="text-[11px] font-medium text-on-surface-variant truncate">
                  Finance Suite
                </div>
              </div>
            </div>
          )}

          {/* Desktop Collapse / Expand M3 Icon Button */}
          <button
            type="button"
            onClick={onCollapse}
            title={collapsed ? 'Expand drawer' : 'Collapse drawer'}
            aria-label={collapsed ? 'Expand drawer' : 'Collapse drawer'}
            className="hidden lg:flex w-9 h-9 rounded-full hover:bg-surface-container active:bg-surface-container-high items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer shrink-0"
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>

          {/* Mobile Drawer Close Button */}
          <button
            type="button"
            onClick={() => setMobileOpen?.(false)}
            aria-label="Close navigation menu"
            className="lg:hidden w-9 h-9 rounded-full hover:bg-surface-container flex items-center justify-center text-on-surface-variant cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* ── Navigation Drawer / Rail Items ── */}
        <nav className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain no-scrollbar pb-3 ${collapsed ? 'px-1 space-y-1' : 'px-3 space-y-0.5'}`}>
          {SECTIONS.map((section, si) => {
            const items = NAV_ITEMS.filter((i) => i.section === section.key);
            return (
              <div key={section.key} className={si > 0 && !collapsed ? 'pt-3' : undefined}>
                {!collapsed && items.length > 0 && (
                  <div className="px-4 pb-1.5 text-[11.5px] font-semibold text-on-surface-variant/75 tracking-wide">
                    {section.label}
                  </div>
                )}
                {collapsed && si > 0 && (
                  <div className="w-8 h-px bg-outline-variant/50 mx-auto my-2" />
                )}
                <div className="space-y-0.5">
                  {items.map((item) => (
                    <NavItemLink
                      key={item.path}
                      item={item}
                      collapsed={collapsed}
                      setMobileOpen={setMobileOpen}
                      onSecureClick={handleSecureClick}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        {/* ── Subtle Footer Profile Chip ── */}
        {user && (
          <div className="p-3 shrink-0">
            {collapsed ? (
              <button
                type="button"
                onClick={() => navigate('/settings')}
                title={`${user.name}${roleLabel ? ` · ${roleLabel}` : ''}`}
                className="w-10 h-10 mx-auto rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs flex items-center justify-center transition-colors cursor-pointer"
              >
                {user.name.charAt(0).toUpperCase()}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/settings')}
                className="w-full px-3 py-2.5 rounded-2xl bg-surface-container-low hover:bg-surface-container flex items-center gap-2.5 text-left transition-colors cursor-pointer"
              >
                <div className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center text-xs font-bold shrink-0">
                  {user.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-on-surface truncate">
                    {user.name}
                  </div>
                  {roleLabel && (
                    <div className="text-[11px] text-on-surface-variant truncate">
                      {roleLabel}
                    </div>
                  )}
                </div>
              </button>
            )}
          </div>
        )}
      </aside>
    </>
  );
}
