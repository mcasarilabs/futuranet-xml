import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { createQueryClient } from '../shared/api/query-client';
import type { CompanyView } from '../shared/api/types';
import { AuthProvider } from '../shared/auth/AuthProvider';
import { CompanySelectionProvider } from '../shared/selection/CompanySelectionProvider';
import { PeriodProvider } from '../shared/selection/PeriodProvider';
import { ToastProvider } from '../shared/ui/Toast';
import { ADMIN, COMPANY_FILIAL, COMPANY_MATRIZ, MEMBER, PLATFORM_USER } from './fixtures';
import { apiError, mockApi, type MockHandler } from './mock-api';

export interface RenderOptions {
  route?: string;
  path?: string;
  auth?: 'admin' | 'member' | 'platform' | 'anonymous';
  companies?: CompanyView[];
  selectedCompanyId?: string | null;
  api?: Record<string, MockHandler>;
  extraRoutes?: RouteObject[];
}

export function renderWithProviders(
  ui: ReactElement,
  options: RenderOptions = {},
): RenderResult & {
  router: ReturnType<typeof createMemoryRouter>;
  api: ReturnType<typeof mockApi>;
  user: ReturnType<typeof userEvent.setup>;
  queryClient: QueryClient;
} {
  const queryClient = createQueryClient({ retry: false });
  if (options.selectedCompanyId) {
    localStorage.setItem('gx.selectedCompanyId', options.selectedCompanyId);
  }
  const auth = options.auth ?? 'admin';
  const me =
    auth === 'anonymous'
      ? apiError(401, 'UNAUTHENTICATED', 'Sessão expirada. Entre novamente.')
      : {
          user: auth === 'member' ? MEMBER : auth === 'platform' ? PLATFORM_USER : ADMIN,
        };
  const api = mockApi({
    'GET /api/auth/me': me,
    'GET /api/companies': { items: options.companies ?? [COMPANY_MATRIZ, COMPANY_FILIAL] },
    'GET /api/notifications': { items: [] },
    ...options.api,
  });
  const router = createMemoryRouter(
    [
      {
        path: options.path ?? '*',
        element: (
          <CompanySelectionProvider>
            <PeriodProvider>{ui}</PeriodProvider>
          </CompanySelectionProvider>
        ),
      },
      ...(options.extraRoutes ?? []),
    ],
    { initialEntries: [options.route ?? '/'] },
  );
  const result = render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { ...result, router, api, user: userEvent.setup(), queryClient };
}
