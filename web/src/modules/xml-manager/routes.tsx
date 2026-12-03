import type { RouteObject } from 'react-router';
import { DashboardPage } from './pages/DashboardPage';
import { ExplorerPage } from './pages/ExplorerPage';
import { XM_PATHS } from './paths';

export const xmlManagerRoutes: RouteObject[] = [
  { path: XM_PATHS.dashboard, element: <DashboardPage /> },
  { path: XM_PATHS.explorer, element: <ExplorerPage /> },
];
