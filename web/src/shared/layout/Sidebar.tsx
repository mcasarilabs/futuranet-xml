import clsx from 'clsx';
import { ChevronDown, FileCode2, Menu } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import { PRODUCT_NAME } from '../brand';
import { t } from '../messages';
import { Button } from '../ui/Button';
import type { NavGroup, NavItem, ShellStatus } from './nav-types';

export const SIDEBAR_COLLAPSED_STORAGE_KEY = 'gx.sidebarCollapsed';

const DOT_CLASSES = {
  ok: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-red-500',
} as const;
const DOT_LABELS = {
  ok: 'nav.health.ok',
  warning: 'nav.health.warning',
  danger: 'nav.health.danger',
} as const;

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function ItemBadge({ item, status }: { item: NavItem; status: ShellStatus }) {
  if (item.badge === 'recoveryCount' && status.recoveryCount > 0) {
    return (
      <>
        <span
          aria-hidden="true"
          className="ml-auto rounded-full bg-status-warning-bg px-2 text-xs text-status-warning-fg"
        >
          {status.recoveryCount}
        </span>{' '}
        <span className="sr-only">{t('nav.badge.pending', { count: status.recoveryCount })}</span>
      </>
    );
  }
  if (item.badge === 'sefazHealth') {
    return (
      <>
        <span
          data-testid="sefaz-log-dot"
          aria-hidden="true"
          className={clsx('ml-auto h-2 w-2 rounded-full', DOT_CLASSES[status.sefazLogDot])}
        />{' '}
        <span className="sr-only">{t(DOT_LABELS[status.sefazLogDot])}</span>
      </>
    );
  }
  return null;
}

function GroupSection(props: {
  group: NavGroup;
  open: boolean;
  onToggle(): void;
  status: ShellStatus;
}) {
  const listId = useId();
  const Icon = props.group.icon;
  return (
    <div>
      <button
        type="button"
        aria-expanded={props.open}
        aria-controls={listId}
        onClick={props.onToggle}
        className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-text hover:bg-sidebar-active"
      >
        <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
        <span className="flex-1 text-left">{t(props.group.labelKey)}</span>
        <ChevronDown
          aria-hidden="true"
          className={clsx('h-4 w-4 transition-transform', props.open && 'rotate-180')}
        />
      </button>
      {props.open ? (
        <ul id={listId} className="ml-6 mt-1 space-y-1 border-l border-white/10 pl-2">
          {props.group.items.map((item) => (
            <li key={item.id}>
              <NavLink
                to={item.path}
                className={({ isActive }) =>
                  clsx(
                    'flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm',
                    isActive
                      ? 'bg-sidebar-active text-white'
                      : 'text-sidebar-muted hover:text-sidebar-text',
                  )
                }
              >
                {t(item.labelKey)}
                <ItemBadge item={item} status={props.status} />
              </NavLink>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function Sidebar(props: {
  groups: NavGroup[];
  status: ShellStatus;
  selector?: ReactNode;
  footer?: (collapsed: boolean) => ReactNode;
}) {
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const groupsForPath = (pathname: string) =>
    props.groups.filter((g) => g.items.some((i) => pathname.startsWith(i.path))).map((g) => g.id);
  const [openGroups, setOpenGroups] = useState<Set<string>>(
    () => new Set(groupsForPath(location.pathname)),
  );
  const [seenPath, setSeenPath] = useState(location.pathname);
  if (seenPath !== location.pathname) {
    // Navigation (e.g. the "/" redirect) opens the group of the new route.
    setSeenPath(location.pathname);
    setOpenGroups((current) => new Set([...current, ...groupsForPath(location.pathname)]));
  }

  function setCollapsedPersist(next: boolean) {
    try {
      if (next) localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, '1');
      else localStorage.removeItem(SIDEBAR_COLLAPSED_STORAGE_KEY);
    } catch {
      // Preference is optional.
    }
    setCollapsed(next);
  }

  function toggleGroup(id: string) {
    setOpenGroups((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return (
    <aside
      data-collapsed={collapsed}
      className={clsx(
        'flex h-screen flex-col bg-sidebar text-sidebar-text transition-all',
        collapsed ? 'w-[72px]' : 'w-[264px]',
      )}
    >
      <div className="flex items-center justify-between gap-2 px-4 py-4">
        <div className="flex items-center gap-2">
          <FileCode2 aria-hidden="true" className="h-6 w-6 text-primary" />
          <span className={clsx('text-lg font-semibold', collapsed && 'sr-only')}>
            {PRODUCT_NAME}
          </span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
          onClick={() => setCollapsedPersist(!collapsed)}
          className="text-sidebar-text"
        >
          <Menu aria-hidden="true" className="h-5 w-5" />
        </Button>
      </div>
      {!collapsed && props.selector ? <div className="px-4 pb-3">{props.selector}</div> : null}
      <nav aria-label={t('nav.mainMenu')} className="flex-1 space-y-1 overflow-y-auto px-3">
        {collapsed
          ? props.groups.map((g) => {
              const Icon = g.icon;
              return (
                <button
                  key={g.id}
                  type="button"
                  aria-label={t(g.labelKey)}
                  onClick={() => {
                    setOpenGroups((current) => new Set(current).add(g.id));
                    setCollapsedPersist(false);
                  }}
                  className="flex w-full items-center justify-center rounded-lg p-3 hover:bg-sidebar-active"
                >
                  <Icon aria-hidden="true" className="h-5 w-5" />
                </button>
              );
            })
          : props.groups.map((g) => (
              <GroupSection
                key={g.id}
                group={g}
                open={openGroups.has(g.id)}
                onToggle={() => toggleGroup(g.id)}
                status={props.status}
              />
            ))}
      </nav>
      {props.footer ? <div className="px-3 py-3">{props.footer(collapsed)}</div> : null}
    </aside>
  );
}
