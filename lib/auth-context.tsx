import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  loadStoredSession,
  logoutMobileSession,
  refreshMobileSession,
  type MobileUser,
  type StoredSession,
} from "./auth";
import { registerDeviceForPush } from "./push";
import { clearAllOfflineData } from "./offline-store";

interface AuthContextValue {
  user: MobileUser | null;
  loading: boolean;
  pushStatus: string;
  applySession: (session: StoredSession) => Promise<void>;
  refreshPush: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MobileUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [pushStatus, setPushStatus] = useState("Not checked");

  const refreshPush = useCallback(async () => {
    const res = await registerDeviceForPush();
    setPushStatus(res.status);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const stored = await loadStoredSession();
      if (!active) return;
      if (stored) {
        setUser(stored.user);
        void refreshMobileSession().then((next) => {
          if (active && next) setUser(next.user);
        });
        void refreshPush();
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refreshPush]);

  const applySession = useCallback(
    async (session: StoredSession) => {
      setUser(session.user);
      void refreshPush();
    },
    [refreshPush]
  );

  const signOut = useCallback(async () => {
    await logoutMobileSession();
    await clearAllOfflineData();
    setUser(null);
    setPushStatus("Signed out");
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, pushStatus, applySession, refreshPush, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
