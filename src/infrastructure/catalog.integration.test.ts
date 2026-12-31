import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { one, run } from "./db";
import { getCatalogStatus, refreshJobCatalog, searchCatalogJobs } from "./job-catalog";
import { listingLink } from "@/domain/links";
import { visibleText } from "./markup";
import { catalogSettings, catalogWebSearchConfig, catalogWebSearchPlans } from "@/domain/job-catalog";
import { parseFeedPayload } from "./job-catalog-feeds";
import { applicationChannel } from "@/domain/controls";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]) }));
const feed = { id: "fixture", name: "Fixture jobs", url: "https://careers.fixture.test/feed", kind: "json" as const, official: true, enabled: true };
const at = new Date("2026-09-01T00:00:00Z");
const later = (hours: number) => new Date(at.getTime() + hours * 3600_000);
const sample = { id: "entry", company: "Fixture Inc.", title: "Data analyst", city: "广州",
  sourceUrl: "https://careers.fixture.test/1", description: "<p>Build reports with Python &amp; SQL.</p>",
  publishedAt: at.toISOString(), applicationEmail: "careers@example.test" };

async function refresh(date: Date, jobs: unknown[] | null, tag = "v1") {
  const fetchImpl = vi.fn(async (_input: string | URL, _options?: RequestInit) => jobs === null ?
    new Response(null, { status: 304 }) : Response.json({ jobs }, { headers: { etag: tag } }));
  const result = await refreshJobCatalog({ feeds: [feed], at: date, fetchImpl, includeWebSearch: false });
  expect(result.status).toBe("success");
  return { result, fetchImpl };
}

beforeEach(() => {
  for (const table of ["jobs", "catalog_sources", "catalog_refresh_runs", "hidden_jobs", "sources"])
    run("DELETE FROM " + table);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("catalog freshness with real SQLite statements", () => {
  it("refreshes a cached response without bringing back missing jobs", async () => {
    await refresh(at, [sample, { ...sample, id: "two", title: "Engineer" }]);
    await refresh(later(1), [sample], "v2");
    const cached = await refresh(later(49), null);
    const requestHeaders = new Headers(cached.fetchImpl.mock.calls[0][1]?.headers);
    expect(requestHeaders.get("If-None-Match")).toBe("v2");
    expect(getCatalogStatus(later(49)).freshJobCount).toBe(1);
    expect(one("SELECT lastSeenAt FROM jobs WHERE catalogExternalId='two'")?.lastSeenAt).toBe(at.toISOString());
    expect(one("SELECT firstSeenAt FROM jobs WHERE catalogExternalId='entry'")?.firstSeenAt).toBe(at.toISOString());
    await refresh(later(50), []);
    await refresh(later(100), null);
    expect(getCatalogStatus(later(100)).freshJobCount).toBe(0);
  });

  it("respects publication age and explicit expiry even with repeated 304 replies", async () => {
    await refresh(at, [sample, { ...sample, id: "other", title: "Designer", expiresAt: later(2).toISOString() }]);
    await refresh(later(3), null);
    expect(getCatalogStatus(later(3)).freshJobCount).toBe(1);
    await refresh(later(46 * 24), null);
    expect(getCatalogStatus(later(46 * 24)).freshJobCount).toBe(0);
  });

  it("does not spend the visible catalog limit on hidden postings", async () => {
    await refresh(at, [sample]);
    const key = one("SELECT id FROM jobs")!.id;
    run("INSERT INTO hidden_jobs VALUES(?,?)", key, at.toISOString());
    await refreshJobCatalog({ feeds: [feed], settings: { ...catalogSettings(), maxActiveJobs: 1 }, at: later(1),
      fetchImpl: async () => Response.json({ jobs: [sample, { ...sample, id: "other", title: "UX Designer" }] }) });
    vi.useFakeTimers();
    vi.setSystemTime(later(2));
    const matched = searchCatalogJobs({ text: "UX", city: "广州", candidate: {} });
    expect(matched.jobs.map(item => item.title)).toEqual(["UX Designer"]);
    expect(matched.catalog.freshJobCount).toBe(1);
  });

  it("keeps distinct openings on one campaign URL and tracks revocation of a source", async () => {
    await refresh(at, [{ ...sample, id: undefined }, { ...sample, id: undefined, title: "Product designer" }]);
    expect(getCatalogStatus(at).freshJobCount).toBe(2);
    expect(one("SELECT COUNT(DISTINCT catalogExternalId) n FROM jobs")?.n).toBe(2);
    await refreshJobCatalog({ feeds: [], at: later(1), includeWebSearch: false });
    expect(getCatalogStatus(later(1)).freshJobCount).toBe(0);
    const { fetchImpl } = await refresh(later(2), [sample]);
    expect(new Headers(fetchImpl.mock.calls[0][1]?.headers).has("If-None-Match")).toBe(false);
  });

  it("rejects an invalid source response without turning it into a successful empty feed", async () => {
    await refresh(at, [sample]);
    const result = await refreshJobCatalog({ feeds: [feed], at: later(1), fetchImpl: async () => Response.json({ error: "unavailable" }) });
    expect(result.status).toBe("failed");
    expect(one("SELECT lastSuccessAt FROM catalog_sources")?.lastSuccessAt).toBe(at.toISOString());
  });
});

describe("public vacancy evidence", () => {
  it("extracts text once and omits scripts, non-visible content and comments", () => {
    expect(visibleText("<div>R&amp;D <strong>Engineer</strong></div><style>hidden</style><p hidden>salary</p><script>data</script><!-- ignored --><p>Apply now</p>"))
      .toBe("R&D Engineer Apply now");
    expect(visibleText("R&amp;lt; 5 &amp; 7")).toBe("R&lt; 5 & 7");
    expect(visibleText("C++ / C# / R&D, 2 < 3")).toBe("C++ / C# / R&D, 2 < 3");
  });
  it("preserves query parameters that identify a vacancy and rejects placeholder origins", () => {
    expect(listingLink("https://careers.company.org/job?role=44&ref=example.com")).toBe("https://careers.company.org/job?role=44&ref=example.com");
    expect(listingLink("https://boards.example.com/jobs/44")).toBeNull();
    expect(listingLink("mailto:jobs@example.test")).toBeNull();
  });
  it("does not accept footer addresses or unlisted Ashby posts for delivery", () => {
    expect(parseFeedPayload(feed, JSON.stringify([{ ...sample, description: "Read their privacy notice at privacy@example.test", applicationEmail: null }]))[0].applicationEmail).toBeNull();
    const postings = parseFeedPayload({ ...feed, kind: "ashby", company: "Fixture" },
      JSON.stringify({ jobs: [{ ...sample, isListed: false }, { ...sample, isListed: true, jobUrl: sample.sourceUrl, workplaceType: "Hybrid" }] }));
    expect(postings).toHaveLength(1);
    expect(postings[0]).toMatchObject({ workMode: "Hybrid", applicationEmail: null });
  });
  it("disables collection and delivery by default for a new public workspace", async () => {
    vi.stubEnv("JOBPILOT_PUBLIC_SIGNUP", "1");
    const fetchImpl = vi.fn();
    expect((await refreshJobCatalog({ feeds: [feed], fetchImpl })).status).toBe("disabled");
    expect(fetchImpl).not.toHaveBeenCalled();
    const row = { catalogSourceKey: "catalog-web-a", sourceUrl: sample.sourceUrl,
      applicationType: "verified_email", applicationEmail: sample.applicationEmail };
    expect(applicationChannel(row).applicationEmail).toBeNull();
    vi.stubEnv("JOBPILOT_ENABLE_DELIVERY", "1");
    vi.stubEnv("JOBPILOT_VERIFIED_MAIL_HOSTS", "careers.fixture.test");
    expect(applicationChannel(row).applicationEmail).toBe(sample.applicationEmail);
    expect(applicationChannel({ ...row, sourceUrl: "https://careers.fixture.test.invalid/1" }).applicationEmail).toBeNull();
  });
  it("distributes a limited collection budget across configured cities", () => {
    const plans = catalogWebSearchPlans(catalogWebSearchConfig({ JOBPILOT_CATALOG_WEB_SEARCH_MAX_QUERIES: "3" }));
    expect(plans.map(p => p.city)).toEqual(["东莞","广州","深圳"]);
  });
});
