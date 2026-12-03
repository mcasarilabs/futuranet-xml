import type { RouteObject } from 'react-router';
import { DashboardPage } from './pages/DashboardPage';
import { XM_PATHS } from './paths';

export const xmlManagerRoutes: RouteObject[] = [
  { path: XM_PATHS.dashboard, element: <DashboardPage /> },
];
