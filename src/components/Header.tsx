import { LogOut, Wallet } from 'lucide-react';
import type { User } from 'firebase/auth';
import { Avatar } from './ui';

export function Header({ user, onLogout }: { user: User; onLogout: () => void }) {
  const name = user.displayName || user.email || 'Профиль';
  return (
    <header className="pt-safe sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-xl items-center gap-3 px-4">
        <div className="flex items-center gap-2 font-semibold">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-slate-950">
            <Wallet className="h-[18px] w-[18px]" />
          </span>
          Бюджет
        </div>
        <div className="ml-auto flex min-w-0 items-center gap-2">
          <Avatar name={name} photoURL={user.photoURL} size={30} />
          <span className="max-w-[9rem] truncate text-sm text-slate-300" title={user.email ?? undefined}>
            {user.displayName?.split(' ')[0] || name}
          </span>
          <button className="icon-btn" onClick={onLogout} aria-label="Выйти" title="Выйти">
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>
    </header>
  );
}
