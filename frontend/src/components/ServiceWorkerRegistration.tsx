"use client";

import { useEffect } from "react";

export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    // Writes must reach the cloud API (or the future LAN API) directly. Remove
    // legacy workers and caches that previously returned synthetic 503s or
    // replayed stale application assets.
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) =>
        Promise.all(registrations.map((registration) => registration.unregister())),
      )
      .catch(() => {});

    if ("caches" in window) {
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys.filter((key) => key.startsWith("gms-cache-")).map((key) => caches.delete(key)),
          ),
        )
        .catch(() => {});
    }
  }, []);

  return null;
}
