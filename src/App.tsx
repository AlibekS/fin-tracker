import { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { clearIndexedDbPersistence, terminate, waitForPendingWrites } from 'firebase/firestore';
import { ensureProfile } from './data/api';
import { getFirebase, isFirebaseConfigured } from './firebase';
import { LoginScreen } from './components/LoginScreen';
import { MainScreen } from './components/MainScreen';
import { ToastProvider, useToast } from './components/Toast';
import { Spinner } from './components/ui';
import { errorText } from './lib/labels';

export default function App() {
  if (!isFirebaseConfigured) return <NotConfigured />;
  return (
    <ToastProvider>
      <AuthGate />
    </ToastProvider>
  );
}

function AuthGate() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [signingOut, setSigningOut] = useState(false);
  const toast = useToast();

  useEffect(
    () =>
      onAuthStateChanged(getFirebase().auth, (u) => {
        setUser(u);
        if (u) ensureProfile(u).catch((e) => toast({ message: errorText(e), tone: 'error', duration: 6000 }));
      }),
    [toast],
  );

  const logout = useCallback(async () => {
    const { auth, db } = getFirebase();
    // Signing out clears the offline cache, and with it every change not yet sent to the server.
    const synced = await Promise.race([
      waitForPendingWrites(db).then(() => true, () => false),
      new Promise<boolean>((r) => setTimeout(() => r(false), 2500)),
    ]);
    if (
      !synced &&
      !window.confirm('Есть изменения, которые ещё не отправлены на сервер (нет сети). Если выйти сейчас, они пропадут.\n\nВыйти всё равно?')
    ) {
      return;
    }
    // Unmount the data screen first so its live listeners stop before the user is gone.
    flushSync(() => setSigningOut(true));
    try {
      await signOut(auth);
    } catch (e) {
      setSigningOut(false);
      toast({ message: errorText(e), tone: 'error', duration: 6000 });
      return;
    }
    // Drop the offline cache so the next account on this device never sees this one's data.
    try {
      await terminate(db);
      await clearIndexedDbPersistence(db);
    } catch {
      /* another tab may still hold the cache — it is per-user data anyway and guarded by rules */
    }
    window.location.reload();
  }, [toast]);

  if (user === undefined || signingOut) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }
  if (!user) return <LoginScreen />;
  return <MainScreen key={user.uid} user={user} onLogout={logout} />;
}

function NotConfigured() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="card max-w-md p-6 text-sm text-slate-300">
        <h1 className="mb-2 text-lg font-semibold text-white">Firebase не настроен</h1>
        <p>
          Задайте переменные <code className="text-emerald-300">VITE_FIREBASE_*</code> (см. <code>.env.example</code>) в{' '}
          <code>.env.local</code> для локального запуска или в секретах репозитория GitHub для деплоя.
        </p>
      </div>
    </div>
  );
}
