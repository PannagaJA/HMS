import React, { createContext, useContext, useState, useEffect } from 'react';
import type { User } from '../types';
import { 
  loginUser, 
  logoutUser, 
  getStoredUser, 
  getAccessToken,
  saveAuthSession,
  apiClient 
} from '../utils/authService';
import { supabase } from '../lib/supabase';

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (username: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  updateCurrentUser: (updatedUser: Partial<User>) => void;
  refreshUserProfile: () => Promise<User | null>;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * Returns true if the token is a synthetic/fallback token (not a real Supabase JWT).
 * Synthetic tokens are created for students and staff who log in via the fallback path.
 * Supabase has no record of these sessions, so we must NOT let Supabase auth events
 * interfere with them.
 */
const isSyntheticToken = (token: string | null): boolean =>
  typeof token === 'string' && token.startsWith('hms-session-');

let inFlightProfilePromise: Promise<User | null> | null = null;

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => getStoredUser());
  const [token, setToken] = useState<string | null>(() => getAccessToken());
  // Optimistic UI: If stored user exists, don't block the screen with full loader
  const [isLoading, setIsLoading] = useState<boolean>(() => !getStoredUser());

  const refreshUserProfile = async (): Promise<User | null> => {
    if (inFlightProfilePromise) {
      return inFlightProfilePromise;
    }

    inFlightProfilePromise = (async () => {
      try {
        const stored = getStoredUser();
        const storedToken = getAccessToken();

        // Short-circuit for synthetic/fallback sessions.
        if (isSyntheticToken(storedToken) && stored) {
          setUser(stored);
          setToken(storedToken);
          return stored;
        }

        const { data: authData } = await supabase.auth.getUser();
        if (!authData?.user && !stored) {
          setUser(null);
          setToken(null);
          localStorage.removeItem('hms_user');
          localStorage.removeItem('hms_token');
          return null;
        }

        const res = await apiClient.get<User>('/auth/me/');
        if (res.data) {
          if (res.data.is_active === false) {
            await logoutUser();
            setUser(null);
            setToken(null);
            return null;
          }
          setUser(res.data);
          const sessionRes = await supabase.auth.getSession();
          const currentToken = sessionRes.data?.session?.access_token || storedToken || '';
          setToken(currentToken);
          saveAuthSession(currentToken, undefined, res.data);
          return res.data;
        } else if (stored) {
          setUser(stored);
          if (storedToken) setToken(storedToken);
          return stored;
        }
      } catch (err) {
        console.error('Session restoration background check:', err);
        const stored = getStoredUser();
        if (stored) {
          setUser(stored);
          setToken(getAccessToken());
          return stored;
        }
      } finally {
        setIsLoading(false);
        inFlightProfilePromise = null;
      }
      return null;
    })();

    return inFlightProfilePromise;
  };

  useEffect(() => {
    // 1. Initial restoration on page refresh
    refreshUserProfile();

    // 2. Listen to Supabase auth events
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      const currentToken = getAccessToken();

      if (event === 'SIGNED_OUT') {
        // FIX 1: Do NOT clear state for synthetic/fallback sessions.
        // Supabase fires SIGNED_OUT because it has no record of them, but
        // the user is legitimately logged in via our fallback auth path.
        if (isSyntheticToken(currentToken)) {
          return;
        }
        setUser(null);
        setToken(null);
        localStorage.removeItem('hms_user');
        localStorage.removeItem('hms_token');
      } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        if (session) {
          setToken(session.access_token);
          // FIX 2: Persist the refreshed JWT to localStorage so it stays in sync.
          // Previously only React state was updated, causing hms_token to go stale
          // after Supabase silently auto-refreshed an expiring JWT.
          saveAuthSession(session.access_token, undefined, undefined);
        }
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // 3. Realtime deactivation listener: immediately revoke session if profile is deactivated
  useEffect(() => {
    if (!user?.id) return;
    let channel: any = null;
    try {
      const channelName = `profile_active_guard_${user.id}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      channel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${user.id}` },
          async (payload: any) => {
            if (payload?.new?.is_active === false) {
              await logoutUser();
              setUser(null);
              setToken(null);
            }
          }
        )
        .subscribe();
    } catch (err) {
      console.warn('Realtime profile guard skipped:', err);
    }

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [user?.id]);

  const updateCurrentUser = (updatedUser: Partial<User>) => {
    setUser((prev) => {
      const merged = prev ? ({ ...prev, ...updatedUser } as User) : (updatedUser as User);
      const currentToken = getAccessToken();
      if (currentToken) {
        saveAuthSession(currentToken, undefined, merged);
      }
      return merged;
    });
  };

  const login = async (username: string, password: string): Promise<User> => {
    setIsLoading(true);
    try {
      const res = await loginUser(username, password);
      if (!res.user) throw new Error('User profile not found');
      setUser(res.user);
      setToken(res.access);
      return res.user;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    await logoutUser();
    setUser(null);
    setToken(null);
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      token, 
      login, 
      logout, 
      updateCurrentUser, 
      refreshUserProfile, 
      isLoading 
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
