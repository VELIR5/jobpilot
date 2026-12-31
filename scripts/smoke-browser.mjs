import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { docxResume, pdfResume } from "./resume-fixtures.mjs";
import { chromium } from "playwright-core";

export async function verifyInChrome(origin, fixture) {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => {
      if (response.status() >= 500) errors.push(new URL(response.url()).pathname + " " + response.status());
    });
    await context.route("**/*", route => {
      if (new URL(route.request().url()).origin === origin) return route.continue();
      return route.abort();
    });
    const button = name => page.getByRole("button", { name, exact: true });
    const field = name => page.getByRole("textbox", { name, exact: true });
    const ready = name => page.getByRole("heading", { name, exact: true }).first().waitFor();
    const fits = async () => assert.equal(await page.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth + 1), true, "Page should fit the viewport");
    await page.goto(origin + "/welcome");
    await fits();
    await page.goto(origin + "/invite");
    await ready("登录求职工作台");
    await context.addCookies([{ name: fixture.name, value: fixture.value, url: origin, httpOnly: true, sameSite: "Lax" }]);
    await page.goto(origin);
    await ready("今天的安排");
    await fits();
    await button("添加职位").click();
    await field("职位名称").fill("数据分析师");
    await field("公司").fill("演示工作室");
    await field("职位描述").fill("使用 Python、SQL 处理数据并制作运营分析报表。");
    await field("私人笔记").fill("仅用户可见");
    await field("下一步").fill("复习 SQL");
    await page.locator("input[type=date]").fill("2026-12-30");
    await page.getByRole("combobox", { name: "求职阶段" }).selectOption("interview");
    await button("保存到看板").click();
    await page.locator(".jp-card").waitFor();
    await page.reload();
    await page.locator(".jp-card").waitFor();
    await fits();
    await button("按跟进日期查看").click();
    await page.locator(".jp-agenda").getByText("复习 SQL").waitFor();
    await page.locator(".jp-backups summary").click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByText("导出看板", { exact: true }).click()]);
    const backup = await readFile(await download.path());
    const data = JSON.parse(backup);
    assert.equal(data.items.length, 1);
    assert.equal(data.items[0].stage, "interview");
    assert.equal(data.items[0].notes, "仅用户可见");
    assert.equal(data.items[0].events[0].stage, "interview");
    await page.locator(".jp-backups input[type=file]").setInputFiles({ name: "board.json", mimeType: "application/json", buffer: backup });
    await button("确认导入").click();
    await page.getByText(/跳过 1 条已有记录/).waitFor();
    await page.goto(origin);
    await ready("今天的安排");
    await page.getByRole("button", { name: /上传简历/ }).first().click();
    await ready("上传你的简历");
    const resume = Buffer.from("Data analyst, SQL, Python. Built reports and data quality dashboards.");
    await page.locator("input[name=file]").setInputFiles({ name: "fixture.txt", mimeType: "text/plain", buffer: resume });
    await button("上传并解析").click();
    await ready("确认关键信息");
    await page.locator("input[name=skills]").fill("SQL,Python");
    await button("确认简历信息").click();
    await page.locator(".jp-card").click();
    await button("对照我的简历").click();
    await page.locator(".jp-chips").first().getByText("SQL", { exact: true }).waitFor();
    await page.setViewportSize({ width: 1280, height: 900 });
    await fits();
    await button("账户设置").click();
    await ready("隐私与安全");
    await page.locator("summary").filter({ hasText: "管理已上传的简历" }).click();
    const [attachment] = await Promise.all([page.waitForEvent("download"), page.getByText("原始文件", { exact: true }).click()]);
    assert.deepEqual(await readFile(await attachment.path()), resume);
    for (const file of [
      { name: "fixture.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: await docxResume() },
      { name: "fixture.pdf", mimeType: "application/pdf", buffer: pdfResume() },
    ]) {
      const response = await context.request.post(origin + "/api/resume", { multipart: { file } });
      assert.equal(response.status(), 200, file.name);
      const parsed = JSON.parse((await response.json()).versions[0].parsedJson);
      assert.ok(parsed.skills.includes("SQL") && parsed.skills.includes("Python"), file.name);
    }
    await button("注销账户").click();
    await page.getByRole("textbox", { name: /确认删除/ }).fill("注销账户");
    await button("永久注销").click();
    await page.waitForURL(origin + "/welcome");
    assert.equal((await context.request.get(origin + "/api/state")).status(), 401);
    assert.deepEqual(errors, []);
    console.log("Chrome passed: public pages, mobile board, backup, resume, analysis, deletion and revoked session.");
  } finally {
    await browser.close();
  }
}
