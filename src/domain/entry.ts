import { z } from "zod";
import { STAGES } from "./opportunities";

const text = (max: number) => z.string().trim().max(max).default("");
export const entry = z.object({
  title: z.string().trim().min(1).max(240), company: z.string().trim().min(1).max(240),
  city: text(120), description: text(16000), notes: text(4000), nextAction: text(240), salary: text(100),
  stage: z.enum(STAGES).default("saved"), dueDate: z.iso.date().nullable().default(null),
  url: text(2000).refine((s) => {
    if (!s) return true;
    try {
      const u = new URL(s);
      return ["http:", "https:"].includes(u.protocol) && !u.username && !u.password;
    } catch { return false; }
  }),
});
