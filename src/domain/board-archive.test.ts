import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { ARCHIVE_BYTES, backupParts, parseBackup, type BoardArchive } from "./board-archive";

function archive(size: number): BoardArchive {
  const stamp = "2026-11-02T08:00:00.000Z";
  const notes = "准备材料与面试复盘。".repeat(260);
  return { version: 1, items: Array.from({ length: size }, (_, index) => ({
    id: randomUUID(), title: "项目助理 " + index, company: "示例企业", notes, nextAction: "核对资料",
    jobId: null, stage: "interview", createdAt: stamp, updatedAt: stamp, revision: 2,
    dueDate: "2027-02-01", city: "广州", url: "", description: "", salary: "",
    events: [{ stage: "saved", createdAt: stamp }, { stage: "interview", createdAt: stamp }],
  })) };
}

it("round-trips the full 3000-record board in UTF-8 sized batches without splitting histories", () => {
  const big = archive(3000);
  const parts = backupParts(big);
  expect(parts.length).toBeGreaterThan(1);
  const restored = parts.flatMap(part => {
    const json = JSON.stringify(part);
    expect(Buffer.byteLength(json)).toBeLessThanOrEqual(ARCHIVE_BYTES);
    return parseBackup(json).items;
  });
  expect(restored.map(item => item.id)).toEqual(big.items.map(item => item.id));
  expect(restored[2999]).toEqual(big.items[2999]);
}, 20_000);

it("honors the exact batch boundary, including commas and structural bytes", () => {
  const small = archive(2);
  const length = Buffer.byteLength(JSON.stringify(small));
  expect(backupParts(small, length)).toHaveLength(1);
  expect(backupParts(small, length - 1)).toHaveLength(2);
  expect(() => backupParts(small, 30)).toThrow("超过单次导入上限");
  expect(backupParts(archive(0))).toEqual([]);
});
