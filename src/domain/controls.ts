// Private upgrades keep existing capabilities unless disabled. Public and paid sites opt in.
export function services(env: Record<string, string | undefined> = process.env) {
  const hosted = env.JOBPILOT_PUBLIC_SIGNUP === "1" || env.JOBPILOT_SALES === "1";
  const active = (value: string | undefined) => value === "1" || (value === undefined && !hosted);
  return { catalog: active(env.JOBPILOT_ENABLE_CATALOG), delivery: active(env.JOBPILOT_ENABLE_DELIVERY) };
}

export const categories = ["已过期", "信息不符", "疑似虚假或收费", "联系方式异常", "其他风险"] as const;

export function allowedMailHost(value: string) {
  const approved = (process.env.JOBPILOT_VERIFIED_MAIL_HOSTS || "").toLowerCase().split(",").map(s => s.trim()).filter(Boolean);
  try {
    const url = new URL(value);
    return url.protocol === "https:" && approved.includes(url.hostname.toLowerCase());
  } catch { return false; }
}

export function applicationChannel<T extends { catalogSourceKey?: string; sourceUrl?: string; applicationType: string; applicationEmail: string | null }>(row: T) {
  if (!services().delivery || (row.catalogSourceKey?.startsWith("catalog-web-") && !allowedMailHost(row.sourceUrl || "")))
    return { ...row, applicationType: "official_apply", applicationEmail: null };
  return row;
}
