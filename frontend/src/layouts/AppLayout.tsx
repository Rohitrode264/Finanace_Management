import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { SidebarNav } from '../components/sidebar/SidebarNav';
import { AppHeader } from '../components/layout/AppHeader';
import { useTopBarStore } from '../store/topBarStore';
import { useThemeStore } from '../store/themeStore';

const ROUTE_META: Record<string, { title: string; subtitle: string }> = {
  '/dashboard': { title: 'Dashboard', subtitle: 'Overview of your financial institute operations.' },
  '/admissions': { title: 'Daily Admissions', subtitle: 'Track new admissions and fee deposits recorded today.' },
  '/students': { title: 'Students', subtitle: 'Create, view, and manage student records.' },
  '/students/new': { title: 'New Admission', subtitle: 'Register a student profile, assign their academic class, and configure concessions.' },
  '/classes': { title: 'Programs & Fees', subtitle: 'Manage class templates, academic years, and installment fee structures.' },
  '/enrollments': { title: 'Enrollments', subtitle: 'Manage class placements, fee concessions, and course transfers.' },
  '/payments': { title: 'Collect Payment', subtitle: 'Search a student to record a fee payment and issue an official receipt.' },
  '/ledger': { title: 'Student Ledger', subtitle: 'Inspect fee statements, installment credits, concessions, and official receipts.' },
  '/receipts': { title: 'Receipts', subtitle: 'View and print payment receipts.' },
  '/transactions': { title: 'Transactions', subtitle: 'Audit-grade financial ledger across collections, concessions, and reversals.' },
  '/reports': { title: 'Financial Reports', subtitle: 'Daily collections, concessions, scheduled dispatch, and CP share.' },
  '/eagle-eye': { title: 'Eagle Eye', subtitle: 'Complete institutional overview — enrollments, class breakdown, and dues tracking.' },
  '/users': { title: 'Users', subtitle: 'Manage staff accounts, roles, access status, and biometric credentials.' },
  '/rbac': { title: 'Roles & Permissions', subtitle: 'Configure system permissions and role boundaries for staff members.' },
  '/audit': { title: 'Audit Logs', subtitle: 'Live security trail of critical system actions, permission updates, and logins.' },
  '/settings': { title: 'Settings', subtitle: 'Manage account profile, display appearance, report delivery, and password.' },
};

function getFallbackMeta(pathname: string): { title: string; subtitle: string } {
  if (ROUTE_META[pathname]) return ROUTE_META[pathname];
  if (pathname.startsWith('/classes/') && pathname.endsWith('/students')) {
    return { title: 'Class Students', subtitle: 'Class roster and installment progress.' };
  }
  if (pathname.startsWith('/students/') && pathname.endsWith('/edit')) {
    return { title: 'Edit Student Profile', subtitle: 'Update student, parent, and portal details.' };
  }
  return { title: 'Finance Management', subtitle: '' };
}

export function AppLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const applyTheme = useThemeStore((s) => s.applyTheme);
  const config = useTopBarStore((s) => s.config);

  useEffect(() => {
    applyTheme();
  }, [applyTheme]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      setMobileOpen(false);
    });
    return () => cancelAnimationFrame(raf);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen]);

  // Ensure body overflow is cleared if user switches from mobile to desktop width
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleChange = () => {
      if (mq.matches) {
        setMobileOpen(false);
        document.body.style.overflow = '';
      }
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const fallbackMeta = getFallbackMeta(location.pathname);
  const isCurrentRouteConfig = config.pathname === location.pathname;

  return (
    <div className="flex min-h-dvh lg:h-dvh lg:overflow-hidden bg-surface text-on-surface">
      <SidebarNav
        collapsed={collapsed}
        onCollapse={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
      />

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px] z-[999] lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        )}
      </AnimatePresence>

      <div className="flex-1 flex flex-col min-w-0 overflow-x-clip lg:h-dvh lg:overflow-y-auto lg:overscroll-y-contain">
        <AppHeader
          title={(isCurrentRouteConfig ? config.title : undefined) ?? fallbackMeta.title}
          subtitle={(isCurrentRouteConfig ? config.subtitle : undefined) ?? fallbackMeta.subtitle}
          actions={isCurrentRouteConfig ? config.actions : undefined}
          onMenuClick={() => setMobileOpen(true)}
        />

        <main className="flex-1">
          <div className="page-content page-enter" key={location.pathname}>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
