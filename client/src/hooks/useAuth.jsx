import { createContext, use, useCallback, useMemo, useState } from 'react';
import { api } from '../api.js';

const STORAGE_KEY = 'gamepulse.session';
const AuthContext = createContext(null);

function readSession() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(readSession); // { token, user } or null
  const [dialog, setDialog] = useState(null); // 'signUp', 'logIn' or null

  const saveSession = useCallback((next) => {
    if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEY);
    setSession(next);
  }, []);

  // For requests that need a login. An expired login opens the dialog again.
  const request = useCallback(
    async (path, options) => {
      try {
        return await api(path, { ...options, token: session?.token });
      } catch (err) {
        if (err.status === 401) {
          saveSession(null);
          setDialog('logIn');
        }
        throw err;
      }
    },
    [session, saveSession],
  );

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      request,
      dialog,
      openSignUp: () => setDialog('signUp'),
      openLogIn: () => setDialog('logIn'),
      closeDialog: () => setDialog(null),
      logOut: () => saveSession(null),
      async logIn(details) {
        saveSession(await api('/auth/login', { method: 'POST', body: details }));
      },
      async signUp(details) {
        saveSession(await api('/auth/signup', { method: 'POST', body: details }));
      },
    }),
    [session, request, dialog, saveSession],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export const useAuth = () => use(AuthContext);
