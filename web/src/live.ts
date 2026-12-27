import { useCallback, useEffect, useState } from "react";

/** Reload on demand and every few seconds, keeping the last good data. */
export function useLive<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => {
    try {
      setData(await load());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, deps);

  useEffect(() => {
    reload();
    const timer = setInterval(() => document.visibilityState === "visible" && reload(), 15_000);
    return () => clearInterval(timer);
  }, [reload]);

  return { data, failed, reload };
}
