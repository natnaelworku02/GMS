const DB_NAME = "gms-auth";
const STORE_NAME = "tokens";
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const storage = {
  async setRefreshToken(refreshToken: string): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete("accessToken");
      tx.objectStore(STORE_NAME).put(refreshToken, "refreshToken");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },

  async getRefreshToken(): Promise<string | null> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const refreshReq = tx.objectStore(STORE_NAME).get("refreshToken");
      tx.oncomplete = () => {
        resolve(refreshReq.result || null);
      };
      tx.onerror = () => reject(tx.error);
    });
  },

  async clearTokens(): Promise<void> {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  },
};

/**
 * Runs a token refresh while holding a lock shared by every open tab, so two
 * tabs never present the same refresh token (the server treats reuse as theft
 * and ends the session).
 */
export async function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request("gms-token-refresh", fn) as Promise<T>;
  }
  return fn();
}

export async function clearPrivateBrowserData(): Promise<void> {
  await storage.clearTokens();
  if (typeof caches !== "undefined") {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  }
}
