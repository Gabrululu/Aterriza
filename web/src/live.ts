import { useCallback, useEffect, useState } from "react";
import { Problem, friendly } from "./errors";

/** Reload on demand and every few seconds, keeping the last good data. */
export function useLive<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => {
    try {
      setData(await load());
      setProblem(null);
    } catch (e) {
      setProblem(friendly(e));
    }
  }, deps);

  useEffect(() => {
    reload();
    const timer = setInterval(() => document.visibilityState === "visible" && reload(), 15_000);
    return () => clearInterval(timer);
  }, [reload]);

  return { data, problem, reload };
}
