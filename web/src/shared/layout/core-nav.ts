import { Building2, Settings } from 'lucide-react';
import type { NavGroup } from './nav-types';

export const coreNavGroups: NavGroup[] = [
  {
    id: 'registry',
    labelKey: 'nav.group.registry',
    icon: Building2,
    items: [
      { id: 'companies', labelKey: 'nav.companies', path: '/companies' },
      { id: 'certificates', labelKey: 'nav.certificates', path: '/certificates' },
    ],
  },
  {
    id: 'system',
    labelKey: 'nav.group.system',
    icon: Settings,
    items: [
      { id: 'settings', labelKey: 'nav.settings', path: '/settings' },
      { id: 'users', labelKey: 'nav.users', path: '/users' },
    ],
  },
];
