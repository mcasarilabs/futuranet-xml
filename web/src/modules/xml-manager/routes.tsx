import type { RouteObject } from 'react-router';
import { AccessKeyLookupPage } from './pages/AccessKeyLookupPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExplorerPage } from './pages/ExplorerPage';
import { RecoveryQueuePage } from './pages/RecoveryQueuePage';
import { SefazLogPage } from './pages/SefazLogPage';
import { XM_PATHS } from './paths';

export const xmlManagerRoutes: RouteObject[] = [
  { path: XM_PATHS.dashboard, element: <DashboardPage /> },
  { path: XM_PATHS.explorer, element: <ExplorerPage /> },
  { path: XM_PATHS.lookup, element: <AccessKeyLookupPage /> },
  { path: XM_PATHS.recovery, element: <RecoveryQueuePage /> },
  { path: XM_PATHS.sefazLog, element: <SefazLogPage /> },
];
