import { createContext, useContext, useCallback, useEffect, useRef, useState } from "react";

export async function api<T>(path: string, method = "GET", data?: unknown): Promise<T> {
  const response = await fetch(path, { method, cache: "no-store", signal: AbortSignal.timeout(20000),
    headers: { "Content-Type": "application/json", "X-JobPilot-Action": "account" },
    body: data === undefined ? undefined : JSON.stringify(data) });
  const result = await response.json().catch(() => null);
  if (response.status === 401) location.replace("/invite?next=" + encodeURIComponent(location.pathname + location.search));
  if (!response.ok || !result) throw new Error(result?.error || "服务暂时不可用，请稍后重试");
  return result as T;
}

export const DataClient = createContext(api);

export function message(error: unknown) {
  return error instanceof Error && error.name === "Error" ? error.message : "网络连接异常，请稍后重试";
}

export function useResource<T>(path: string) {
  const client = useContext(DataClient);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const reload = useCallback(async () => {
    const current = ++sequence.current;
    setError("");
    try {
      const value = await client<T>(path);
      if (current === sequence.current) setData(value);
    } catch (e) { if (current === sequence.current) setError(message(e)); }
  }, [path, client]);
  useEffect(() => {
    setData(null);
    void reload();
    return () => { sequence.current++; };
  }, [reload]);
  return { data, error, reload };
}

export function download(name: string, data: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.download = name;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
