import { expect, it } from "vitest";
import { boardCalendar, calendarEntry, reminders, scheduled, type Opportunity } from "./opportunities";

const job: Opportunity = {
  id: "bc49c418-03e2-44b4-afc1-f48c815ae17c", title: "数据分析师", company: "示例科技",
  stage: "interview", dueDate: "2026-02-04", revision: 2, nextAction: "复盘项目",
  notes: "私人笔记", description: "内部描述", createdAt: "", updatedAt: "",
  url: "", jobId: null, salary: "私密薪资", city: "广州",
};
const later = { ...job, dueDate: "2026-03-05", id: "ca57b584-320d-48fe-88e7-d35dad057ab8" };
const items: Opportunity[] = [later, { ...job, stage: "closed" }, { ...job, dueDate: null }, job];

it("sorts current follow-ups without mutating the source order", () => {
  expect(scheduled(items)).toEqual([job, later]);
  expect(reminders(items, "2026-02-04")).toEqual([job]);
  expect(items[0]).toBe(later);
  expect(boardCalendar(items.slice(1, 3))).toBe("");
});

it("exports one calendar, preserving distinct event identities and excluding notes", () => {
  const output = boardCalendar(items).replaceAll("\r\n ", "");
  expect(output.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
  expect(output.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  expect(output).toContain("UID:" + job.id + "@jobpilot\r\nSEQUENCE:2");
  expect(output).toContain("UID:" + later.id + "@jobpilot");
  expect(output.indexOf("20260204")).toBeLessThan(output.indexOf("20260305"));
  for (const secret of [job.salary, job.notes, job.description]) expect(output).not.toContain(secret);
});

it("folds calendar lines by bytes and escapes punctuation and newlines", () => {
  const output = calendarEntry({ ...job, nextAction: "演示,项目;测试\\记录\n新行" + "面试🎯".repeat(40) });
  for (const line of output.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  const unfolded = output.replaceAll("\r\n ", "");
  expect(unfolded).toContain("演示\\,项目\\;测试\\\\记录\\n新行" + "面试🎯".repeat(40));
  expect(output.endsWith("END:VCALENDAR\r\n")).toBe(true);
});
