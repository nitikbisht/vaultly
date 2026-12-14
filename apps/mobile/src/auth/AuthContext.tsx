import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { authApi } from "./api";
import { tokenStorage } from "./tokenStorage";
import type { AuthTokens, VaultlyUser } from "./types";

type AuthContextValue = {
  user: VaultlyUser | null;
  accessToken: string | null;
  isBootstrapping: boolean;
  signIn: (tokens: AuthTokens) => Promise<void>;
  signOut: () => Promise<void>;
  updateUser: (user: VaultlyUser) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: React.PropsWithChildren) {
  const [user, setUser] = useState<VaultlyUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const refreshToken = await tokenStorage.getRefreshToken();
        if (!refreshToken) return;

        const tokens = await authApi.refresh(refreshToken);
        await tokenStorage.setRefreshToken(tokens.refreshToken);
        const profile = await authApi.me(tokens.accessToken);

        if (active) {
          setAccessToken(tokens.accessToken);
          setUser(profile.user);
        }
      } catch {
        await tokenStorage.clearRefreshToken();
      } finally {
        if (active) setIsBootstrapping(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(async (tokens: AuthTokens) => {
    await tokenStorage.setRefreshToken(tokens.refreshToken);
    setAccessToken(tokens.accessToken);
    setUser(tokens.user);
  }, []);

  const signOut = useCallback(async () => {
    const currentAccessToken = accessToken;

    try {
      if (currentAccessToken) {
        await authApi.logout(currentAccessToken);
      }
    } finally {
      await tokenStorage.clearRefreshToken();
      setAccessToken(null);
      setUser(null);
    }
  }, [accessToken]);

  const value = useMemo(
    () => ({
      user,
      accessToken,
      isBootstrapping,
      signIn,
      signOut,
      updateUser: setUser,
    }),
    [user, accessToken, isBootstrapping, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
