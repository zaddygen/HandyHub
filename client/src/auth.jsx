import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [me, setMe] = useState(undefined); // undefined = loading, null = logged out
  const [meta, setMeta] = useState({ trades: [], barangays: [], rules: {}, payments: 'simulated' });

  const refresh = useCallback(async () => {
    try {
      setMe(await api('/auth/me'));
    } catch {
      setMe(null);
    }
  }, []);

  // Trades, barangays and rules from the server. Pages that show these lists call reloadMeta()
  // so a tab left open doesn't keep an old list after the settings change.
  const reloadMeta = useCallback(() => api('/meta').then(setMeta).catch(() => {}), []);

  useEffect(() => {
    refresh();
    reloadMeta();
  }, [refresh, reloadMeta]);

  // admin = true uses the separate admin login, which only accepts admin accounts
  const login = async (email, password, { admin = false } = {}) => {
    await api(admin ? '/auth/admin-login' : '/auth/login', { method: 'POST', body: { email, password } });
    await refresh();
  };
  const register = async (data) => {
    await api('/auth/register', { method: 'POST', body: data });
    await refresh();
  };
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setMe(null);
  };

  return (
    <AuthContext.Provider value={{ me, meta, reloadMeta, refresh, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);

export const HOME = { customer: '/c/find', worker: '/w/jobs', admin: '/a/verify' };
export const LOGIN_PAGE = { admin: '/admin', customer: '/login', worker: '/login' };
