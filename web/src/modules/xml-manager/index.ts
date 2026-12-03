import type { WebModule } from '../../shared/layout/nav-types';
import { xmlManagerNavGroup } from './nav';
import { xmlManagerRoutes } from './routes';

export { useXmlManagerShellStatus } from './api';
export { XmlImportExportSection } from './components/XmlImportExportSection';
export { XM_PATHS } from './paths';

/** Public entry of the xml-manager web module. */
export const xmlManagerWebModule: WebModule = {
  id: 'xml-manager',
  navGroup: xmlManagerNavGroup,
  routes: xmlManagerRoutes,
};
