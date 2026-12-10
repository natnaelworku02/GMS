"use client";

import { useSync } from "@/providers/SyncProvider";
import { WifiOff } from "lucide-react";

export function OfflineBanner() {
  const { isOnline } = useSync();

  if (isOnline) return null;

  return (
    <div
      className="flex items-center justify-center gap-2 bg-destructive/10 px-4 py-2 text-xs font-medium text-destructive"
    >
      <WifiOff size={14} />
      <span>Connection unavailable — reconnect before making changes</span>
    </div>
  );
}
