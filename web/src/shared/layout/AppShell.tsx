import { Outlet } from 'react-router';
import { CnpjSelector } from './CnpjSelector';
import { SefazHealthChip } from './SefazHealthChip';
import { Sidebar } from './Sidebar';
import { UserMenu } from './UserMenu';
import { ShellContext } from './shell-context';
import type { NavGroup, ShellStatus } from './nav-types';

export function AppShell(props: {
  navGroups: NavGroup[];
  status: ShellStatus;
  searchPath: string;
}) {
  return (
    <ShellContext.Provider value={{ searchPath: props.searchPath }}>
      <div className="flex h-screen bg-page font-sans text-slate-900">
        <Sidebar
          groups={props.navGroups}
          status={props.status}
          selector={<CnpjSelector />}
          footer={(c) => (
            <>
              <SefazHealthChip health={props.status.sefazHealth} compact={c} />
              <UserMenu compact={c} />
            </>
          )}
        />
        <main className="flex-1 overflow-y-auto bg-page px-8 py-6">
          <Outlet />
        </main>
      </div>
    </ShellContext.Provider>
  );
}
