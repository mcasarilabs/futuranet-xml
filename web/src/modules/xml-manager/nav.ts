import { FileText } from 'lucide-react';
import type { NavGroup } from '../../shared/layout/nav-types';
import { XM_PATHS } from './paths';

export const xmlManagerNavGroup: NavGroup = {
  id: 'xml-manager',
  labelKey: 'nav.group.xmlManager',
  icon: FileText,
  items: [
    { id: 'dashboard', labelKey: 'nav.dashboard', path: XM_PATHS.dashboard },
    { id: 'explorer', labelKey: 'nav.explorer', path: XM_PATHS.explorer },
    { id: 'lookup', labelKey: 'nav.lookup', path: XM_PATHS.lookup },
    {
      id: 'recovery',
      labelKey: 'nav.recovery',
      path: XM_PATHS.recovery,
      badge: 'recoveryCount',
    },
    {
      id: 'sefaz-log',
      labelKey: 'nav.sefazLog',
      path: XM_PATHS.sefazLog,
      badge: 'sefazHealth',
    },
  ],
};
