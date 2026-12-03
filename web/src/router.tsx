import { Navigate, type RouteObject } from 'react-router';
import { webModules } from './modules/registry';
import { XM_PATHS, XmlImportExportSection, useXmlManagerShellStatus } from './modules/xml-manager';
import { LoginPage } from './shared/auth/LoginPage';
import { RequireAuth } from './shared/auth/RequireAuth';
import { AppShell } from './shared/layout/AppShell';
import { coreNavGroups } from './shared/layout/core-nav';
import { t } from './shared/messages';
import { CompanySelectionProvider } from './shared/selection/CompanySelectionProvider';
import { PeriodProvider } from './shared/selection/PeriodProvider';
import { CertificatesPage } from './shared/pages/CertificatesPage';
import { CompaniesPage } from './shared/pages/CompaniesPage';
import { UsersPage } from './shared/pages/UsersPage';
import { SettingsPage } from './shared/pages/SettingsPage';
import { EmptyState } from './shared/ui/EmptyState';

const navGroups = [...webModules.map((m) => m.navGroup), ...coreNavGroups];

function NotFound() {
  return <EmptyState title={t('notFound.title')} description={t('notFound.description')} />;
}

function ShellWithStatus() {
  const status = useXmlManagerShellStatus();
  return <AppShell navGroups={navGroups} status={status} searchPath={XM_PATHS.explorer} />;
}

function RootLayout() {
  return (
    <RequireAuth>
      <CompanySelectionProvider>
        <PeriodProvider>
          <ShellWithStatus />
        </PeriodProvider>
      </CompanySelectionProvider>
    </RequireAuth>
  );
}

export const appRoutes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  {
    element: <RootLayout />,
    children: [
      { index: true, element: <Navigate to={XM_PATHS.dashboard} replace /> },
      ...webModules.flatMap((m) => m.routes),
      { path: '/companies', element: <CompaniesPage /> },
      { path: '/certificates', element: <CertificatesPage /> },
      { path: '/users', element: <UsersPage /> },
      { path: '/settings', element: <SettingsPage sections={<XmlImportExportSection />} /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];
