import { fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type { BaseQueryFn, FetchArgs, FetchBaseQueryError } from "@reduxjs/toolkit/query/react";
import type { RootState } from "@/lib/store";
import { logout, setTokens } from "@/features/auth/authSlice";
import { clearPrivateBrowserData, storage, withRefreshLock } from "@/lib/storage";
import { clearMutations } from "./queue";
import { cacheQuery, clearQueryCache, getCachedQuery } from "./cache";

const baseQuery = fetchBaseQuery({
  baseUrl: process.env.NEXT_PUBLIC_API_URL,
  timeout: 8000,
  prepareHeaders: (headers, { getState }) => {
    const token = (getState() as RootState).auth?.accessToken;
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    return headers;
  },
});

type RefreshResult = "success" | "rejected" | "network";

let refreshInFlight: Promise<RefreshResult> | null = null;

function requestUrl(args: FetchArgs | string): string {
  return typeof args === "string" ? args : args.url;
}

async function refreshSession(
  api: Parameters<typeof baseQuery>[1],
  extraOptions: Parameters<typeof baseQuery>[2],
): Promise<RefreshResult> {
  return withRefreshLock(() => refreshSessionLocked(api, extraOptions));
}

async function refreshSessionLocked(
  api: Parameters<typeof baseQuery>[1],
  extraOptions: Parameters<typeof baseQuery>[2],
): Promise<RefreshResult> {
  // Another tab may already have rotated the token; always use the newest one.
  const storedToken = await storage.getRefreshToken().catch(() => null);
  const refreshToken = storedToken ?? (api.getState() as RootState).auth.refreshToken;
  if (!refreshToken) return "rejected" as const;

  const refreshed = await baseQuery(
    { url: "/auth/refresh", method: "POST", body: { refresh_token: refreshToken } },
    api,
    extraOptions,
  );
  if (refreshed.error) {
    return typeof refreshed.error.status === "string" ? "network" as const : "rejected" as const;
  }
  if (!refreshed.data) return "rejected" as const;

  const tokens = refreshed.data as { access_token: string; refresh_token: string };
  await storage.setRefreshToken(tokens.refresh_token);
  api.dispatch(setTokens({ accessToken: tokens.access_token, refreshToken: tokens.refresh_token }));
  return "success" as const;
}

function isNetworkError(error: unknown): boolean {
  if (error && typeof error === "object" && "status" in error) {
    return (error as FetchBaseQueryError).status === "FETCH_ERROR";
  }
  return false;
}

function getMethod(args: FetchArgs | string): string {
  if (typeof args === "string") return "GET";
  return args.method ?? "GET";
}

function asFetchArgs(args: FetchArgs | string): FetchArgs | null {
  if (typeof args === "string") return null;
  return args;
}

export const offlineAwareBaseQuery: BaseQueryFn<
  FetchArgs | string,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  let result = await baseQuery(args, api, extraOptions);
  const url = requestUrl(args);

  if (
    result.error?.status === 401 &&
    !["/auth/login", "/auth/refresh", "/auth/logout"].some((path) => url.includes(path))
  ) {
    refreshInFlight ??= refreshSession(api, extraOptions).finally(() => {
      refreshInFlight = null;
    });
    const refreshResult = await refreshInFlight;
    if (refreshResult === "success") {
      result = await baseQuery(args, api, extraOptions);
    } else if (refreshResult === "rejected") {
      await Promise.all([clearPrivateBrowserData(), clearMutations(), clearQueryCache()]);
      api.dispatch(logout());
    }
  }
  const method = getMethod(args);
  const fetchArgs = asFetchArgs(args);

  if (result.error && isNetworkError(result.error)) {
    if (fetchArgs) {
      const cacheKey = `${fetchArgs.method ?? "GET"}:${fetchArgs.url}`;
      const cached = await getCachedQuery(cacheKey);
      if (cached) {
        return { data: cached.data };
      }
    }
  }

  if (!result.error && fetchArgs && method === "GET") {
    const cacheKey = `${fetchArgs.method ?? "GET"}:${fetchArgs.url}`;
    await cacheQuery(cacheKey, result.data);
  }

  return result;
};
