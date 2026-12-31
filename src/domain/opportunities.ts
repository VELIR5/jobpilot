export const STAGES = ["saved", "applied", "interview", "offer", "closed"] as const;
export type Stage = typeof STAGES[number];
export const STAGE_LABEL: Record<Stage, string> = {
  saved: "待投递", applied: "已投递", interview: "面试中", offer: "已获录用", closed: "已结束",
};
export type Opportunity = {
  id: string; title: string; company: string; city: string; url: string; description: string;
  salary: string; stage: Stage; notes: string; nextAction: string; dueDate: string | null;
  jobId: string | null; createdAt: string; updatedAt: string; revision: number;
};
export type StageEvent = { stage: Stage; createdAt: string };

export function localDay(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

export function reminders<T extends Pick<Opportunity, "stage" | "dueDate">>(items: T[], day = localDay()) {
  return items.filter((item) => item.stage !== "closed" && item.dueDate && item.dueDate <= day)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
}

type CalendarItem = Pick<Opportunity, "id" | "company" | "title" | "stage" | "dueDate" | "revision" | "nextAction">;

export function scheduled<T extends Pick<Opportunity, "stage" | "dueDate">>(items: T[]) {
  return items.filter(v => v.stage !== "closed" && v.dueDate).sort((a,b) => a.dueDate!.localeCompare(b.dueDate!));
}

export function calendarEntry(item: CalendarItem) { return boardCalendar([item]); }

export function boardCalendar(items: CalendarItem[]) {
  const agenda = scheduled(items);
  if (!agenda.length) return "";
  const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/[;,]/g, "\\$&").replace(/[\r\n]+/g, "\\n");
  // iCalendar content lines must not split multibyte characters.
  function fold(s: string) {
    const encoder = new TextEncoder();
    let line = "", bytes = 0;
    for (const char of s) {
      const length = encoder.encode(char).length;
      if (bytes + length > 75) { line += "\r\n "; bytes = 1; }
      line += char;
      bytes += length;
    }
    return line;
  }
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//JobPilot//Follow-up//ZH",
    ...agenda.flatMap(item => [
      "BEGIN:VEVENT", "UID:" + item.id + "@jobpilot", "SEQUENCE:" + item.revision,
      "DTSTAMP:" + stamp, "DTSTART;VALUE=DATE:" + item.dueDate!.replaceAll("-", ""),
      "SUMMARY:" + escape((item.nextAction || "求职跟进") + " · " + item.company + " · " + item.title),
      "END:VEVENT",
    ]),
    "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}
