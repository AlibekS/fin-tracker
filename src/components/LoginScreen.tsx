import { useEffect, useState } from 'react';
import { getRedirectResult, signInWithPopup, signInWithRedirect } from 'firebase/auth';
import { Wallet } from 'lucide-react';
import { getFirebase, googleProvider } from '../firebase';
import { Spinner } from './ui';

function authErrorText(code: string): string {
  switch (code) {
    case 'auth/unauthorized-domain':
      return 'Этот домен не добавлен в Authorized domains в Firebase Authentication.';
    case 'auth/operation-not-allowed':
      return 'Вход через Google не включён в Firebase Authentication.';
    case 'auth/network-request-failed':
      return 'Нет связи. Проверьте интернет и попробуйте ещё раз.';
    default:
      return `Не удалось войти (${code || 'неизвестная ошибка'}).`;
  }
}

export function LoginScreen() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getRedirectResult(getFirebase().auth).catch((e) => setError(authErrorText(e?.code ?? '')));
  }, []);

  const signIn = async () => {
    const { auth } = getFirebase();
    setError(null);
    setPending(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (e) {
      const code = (e as { code?: string })?.code ?? '';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        // Fallback only: on GitHub Pages the redirect flow can be blocked by Safari's tracking prevention,
        // so the popup stays the main path. Keep the spinner while the page navigates away.
        try {
          await signInWithRedirect(auth, googleProvider);
        } catch (err) {
          setError(authErrorText((err as { code?: string })?.code ?? ''));
          setPending(false);
        }
        return;
      }
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') setError(authErrorText(code));
    }
    setPending(false);
  };

  return (
    <div className="pt-safe pb-safe flex min-h-screen flex-col items-center justify-center px-6">
      <div className="w-full max-w-sm text-center">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500 text-slate-950">
          <Wallet className="h-8 w-8" />
        </div>
        <h1 className="text-2xl font-bold">Бюджет по выплатам</h1>
        <p className="mt-2 text-sm text-slate-400">Доход, обязательные платежи и что осталось — по авансу и зарплате.</p>

        <button className="btn mt-8 w-full bg-white py-3 text-base text-slate-900 hover:bg-slate-100" onClick={signIn} disabled={pending}>
          {pending ? <Spinner className="h-5 w-5" /> : <GoogleLogo />}
          Войти через Google
        </button>

        {error && <p className="mt-4 rounded-xl bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</p>}
      </div>
    </div>
  );
}

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
