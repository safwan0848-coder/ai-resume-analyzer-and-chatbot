import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { setUnauthorizedHandler } from '../services/api';
import { authService } from '../services/authService';
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  hasTokens,
  setTokens,
} from '../utils/tokenStorage';
import { AuthContext } from './authContextInstance';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(() => hasTokens());

  const clearAuthState = useCallback(() => {
    clearTokens();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(clearAuthState);
    return () => setUnauthorizedHandler(null);
  }, [clearAuthState]);

  const fetchProfile = useCallback(async () => {
    const profile = await authService.getProfile();
    setUser(profile);
    return profile;
  }, []);

  useEffect(() => {
    if (!hasTokens()) {
      return;
    }

    let isMounted = true;

    async function bootstrapSession() {
      try {
        const profile = await authService.getProfile();
        if (isMounted) {
          setUser(profile);
        }
      } catch {
        clearTokens();
        if (isMounted) {
          setUser(null);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    bootstrapSession();

    return () => {
      isMounted = false;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    const data = await authService.login(credentials);
    setTokens(data.tokens);

    try {
      const profile = await authService.getProfile();
      setUser(profile);
      return { ...data, user: profile };
    } catch {
      setUser(data.user);
      return data;
    }
  }, []);

  const register = useCallback(async (payload) => {
    return authService.register(payload);
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const updatedUser = await authService.updateProfile(payload);
    setUser(updatedUser);
    return updatedUser;
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken();
    const accessToken = getAccessToken();

    try {
      if (accessToken && refreshToken) {
        await authService.logout(refreshToken);
      }
    } catch {
      // Clear local session state even if the token was already expired or blacklisted.
    } finally {
      clearAuthState();
    }
  }, [clearAuthState]);

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      login,
      register,
      logout,
      fetchProfile,
      updateProfile,
    }),
    [user, isLoading, login, register, logout, fetchProfile, updateProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
