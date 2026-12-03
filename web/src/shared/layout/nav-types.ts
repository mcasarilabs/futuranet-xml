import type { LucideIcon } from 'lucide-react';
import type { RouteObject } from 'react-router';
import type { SefazHealth } from '../api/types';
import type { MessageKey } from '../messages';

export interface NavItem {
  id: string;
  labelKey: MessageKey;
  path: string;
  badge?: 'recoveryCount' | 'sefazHealth';
}
export interface NavGroup {
  id: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  items: NavItem[];
}
export interface WebModule {
  id: string;
  navGroup: NavGroup;
  routes: RouteObject[];
}
export type SefazLogDot = 'ok' | 'warning' | 'danger';
export interface ShellStatus {
  recoveryCount: number;
  sefazLogDot: SefazLogDot;
  sefazHealth: SefazHealth | null;
}
export const DEFAULT_SHELL_STATUS: ShellStatus = {
  recoveryCount: 0,
  sefazLogDot: 'ok',
  sefazHealth: null,
};
