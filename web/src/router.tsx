import { Navigate, type RouteObject } from 'react-router';
import { webModules } from './modules/registry';
import { XM_PATHS } from './modules/xml-manager';
import { LoginPage } from './shared/auth/LoginPage';
import { RequireAuth } from './shared/auth/RequireAuth';
import { AppShell } from './shared/layout/AppShell';
import { coreNavGroups } from './shared/layout/core-nav';
import { DEFAULT_SHELL_STATUS } from './shared/layout/nav-types';
import { t } from './shared/messages';
import { CompanySelectionProvider } from './shared/selection/CompanySelectionProvider';
import { PeriodProvider } from './shared/selection/PeriodProvider';
import { EmptyState } from './shared/ui/EmptyState';

const navGroups = [...webModules.map((m) => m.navGroup), ...coreNavGroups];

function NotFound() {
  return <EmptyState title={t('notFound.title')} description={t('notFound.description')} />;
}

function RootLayout() {
  return (
    <RequireAuth>
      <CompanySelectionProvider>
        <PeriodProvider>
          <AppShell
            navGroups={navGroups}
            status={DEFAULT_SHELL_STATUS}
            searchPath={XM_PATHS.explorer}
          />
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
      { path: '*', element: <NotFound /> },
    ],
  },
];
