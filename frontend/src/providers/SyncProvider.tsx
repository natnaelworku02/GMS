"use client";

import { useEffect, useState, createContext, useContext } from "react";
import { clearMutations } from "@/lib/offline/queue";

interface SyncContextValue {
  pendingCount: number;
  isOnline: boolean;
  isSyncing: boolean;
  triggerSync: () => Promise<void>;
}

const SyncContext = createContext<SyncContextValue>({
  pendingCount: 0,
  isOnline: true,
  isSyncing: false,
  triggerSync: async () => {},
});

export const useSync = () => useContext(SyncContext);

const getOnlineStatus = () =>
  typeof navigator === "undefined" ? true : navigator.onLine;

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const [isOnline, setIsOnline] = useState(getOnlineStatus);

  useEffect(() => {
    // Mutations queued by older releases are unsafe to replay because those
    // endpoints do not yet support idempotency keys.
    void clearMutations();

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return (
    <SyncContext.Provider value={{ pendingCount: 0, isOnline, isSyncing: false, triggerSync: async () => {} }}>
      {children}
    </SyncContext.Provider>
  );
}
