import type { WebModule } from '../shared/layout/nav-types';
import { xmlManagerWebModule } from './xml-manager';

export type { NavGroup, NavItem, WebModule } from '../shared/layout/nav-types';

export const webModules: WebModule[] = [xmlManagerWebModule];
