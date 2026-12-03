import { useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthProvider';
import { t } from '../messages';

export function userInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0]!.charAt(0);
  const last = words.length > 1 ? words[words.length - 1]!.charAt(0) : '';
  return (first + last).toUpperCase();
}

export function UserMenu({ compact = false }: { compact?: boolean }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  if (!user) return null;

  async function onLogout() {
    await logout();
    navigate('/login', { replace: true });
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape') setOpen(false);
  }

  return (
    <div className="relative" onKeyDown={onKeyDown}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('userMenu.open', { name: user.name })}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 rounded-lg px-2 py-2 hover:bg-sidebar-active"
      >
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white"
        >
          {userInitials(user.name)}
        </span>
        {compact ? null : <span className="truncate text-sm">{user.name}</span>}
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute bottom-full left-0 mb-2 w-full min-w-40 rounded-lg border border-white/10 bg-sidebar p-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => void onLogout()}
            className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-sidebar-active"
          >
            {t('userMenu.logout')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
