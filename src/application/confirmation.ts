import { createHash } from "node:crypto";

// Both clients echo this snapshot identifier. Authorization and selection remain server-side.
export function confirmationId(row: {
  id: string; title: string; company: string; applicationType: string;
  city?: string; workMode?: string | null; sourceUrl?: string; description?: string;
  applicationEmail: string | null; sourceVerified: number | boolean; applicationUrl: string;
}) {
  return createHash("sha256").update(JSON.stringify([
    row.id, row.title, row.company, row.applicationType, row.applicationEmail,
    !!row.sourceVerified, row.applicationUrl, row.city, row.workMode, row.sourceUrl, row.description,
  ])).digest("hex");
}
