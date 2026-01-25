import { useEffect, useMemo, useRef, useState } from "react";
import { api, peekApiCache } from "../utils/api";

type UseCachedApiOptions<T> = {
  enabled?: boolean;
  initialData?: T | null;
  onError?: (err: any) => void;
};

type UseCachedApiResult<T> = {
  data: T | null;
  setData: (next: T | null) => void;
  loading: boolean;
  refreshing: boolean;
  refetch: () => Promise<void>;
};

export function useCachedApi<T = any>(path: string, options: UseCachedApiOptions<T> = {}): UseCachedApiResult<T> {
  const enabled = options.enabled !== false;
  const initial = useMemo(() => {
    if (!enabled) return options.initialData ?? null;
    const cached = peekApiCache<T>(path).value;
    return cached ?? options.initialData ?? null;
  }, [enabled, options.initialData, path]);

  const [data, setData] = useState<T | null>(initial);
  const [loading, setLoading] = useState<boolean>(enabled && initial == null);
  const [refreshing, setRefreshing] = useState(false);

  const latestPath = useRef(path);
  useEffect(() => {
    latestPath.current = path;
  }, [path]);

  // If the route changes, prime state from cache immediately (no flicker).
  useEffect(() => {
    if (!enabled) return;
    const cached = peekApiCache<T>(path).value;
    if (cached != null) {
      setData(cached);
      setLoading(false);
    } else if (options.initialData != null) {
      setData(options.initialData);
      setLoading(false);
    } else {
      setData(null);
      setLoading(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, path]);

  const refetch = async () => {
    if (!enabled) return;
    const hasData = peekApiCache<T>(latestPath.current).value != null || data != null;
    if (hasData) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await api<T>(latestPath.current);
      setData(res);
    } catch (err) {
      options.onError?.(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, path]);

  return { data, setData, loading, refreshing, refetch };
}

