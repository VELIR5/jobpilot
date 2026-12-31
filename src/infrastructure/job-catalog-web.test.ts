import { describe, expect, it, vi } from "vitest";
import { catalogWebSearchConfig, catalogWebSearchPlans } from "@/domain/job-catalog";
import { citedPagesFromResponse, collectWebSearchPlan } from "./job-catalog-web";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]) }));

describe("background web catalog plans", () => {
  it("builds bounded generic plans without candidate personal data", () => {
    const config = catalogWebSearchConfig({
      JOBPILOT_CATALOG_WEB_SEARCH: "1",
      JOBPILOT_MODEL_BASE_URL: "https://model.example/v1",
      JOBPILOT_MODEL_API_KEY: "server-only-key",
      JOBPILOT_MODEL_NAME: "catalog-model",
      JOBPILOT_CATALOG_CITIES: "广州,深圳",
      JOBPILOT_CATALOG_ROLE_FAMILIES: "AI,算法,通信,后端",
      JOBPILOT_CATALOG_WEB_SEARCH_MAX_QUERIES: "3",
    });
    const plans = catalogWebSearchPlans(config);
    expect(config.enabled).toBe(true);
    expect(plans).toHaveLength(3);
    expect(plans[0]).toMatchObject({ city: "广州", roles: ["AI", "算法", "通信"] });
    expect(JSON.stringify(plans)).not.toContain("server-only-key");
  });

  it("collects cited and opened pages, excluding unvisited site operators", () => {
    const hosts = citedPagesFromResponse({
      output: [
        { type: "message", content: [{ type: "output_text", annotations: [{ url: "https://careers.acme.com/job/1" }] }] },
        { type: "web_search_call", action: { type: "open_page", url: "https://jobs.example.org/2" } },
        { type: "web_search_call", action: { type: "search", query: "site:careers.other.com AI engineer" } },
      ],
    });
    expect(hosts).toEqual(new Set(["https://careers.acme.com/job/1", "https://jobs.example.org/2"]));
  });

  it("uses Gemini search grounding and resolves cited redirects before verifying a job", async () => {
    const sourceUrl = "https://93.184.216.34/jobs/ai-1";
    const citation = "https://vertexaisearch.cloud.google.com/grounding-api-redirect/test";
    const job = { title: "AI Engineer", company: "Acme", city: "广州", description: "Build production AI services and maintain the engineering platform.", applicationUrl: sourceUrl, sourceName: "Acme careers", sourceUrl };
    const requests: { url: string; init?: RequestInit }[] = [];
    const result = await collectWebSearchPlan(
      { id: "web-guangzhou-1", city: "广州", roles: ["AI"], name: "广州 AI" },
      {
        baseUrl: "https://model.example/v1", model: "gemini-3.8-flash-high", apiFormat: "gemini", key: "server-only-key", requestTimeoutMs: 10000,
        fetchImpl: async (input, init) => {
          const url = String(input); requests.push({ url, init });
          if (requests.length === 1) return Response.json({ candidates: [{
            content: { parts: [{ text: JSON.stringify([job]) }] },
            groundingMetadata: { webSearchQueries: ["广州 AI 招聘"], groundingChunks: [{ web: { uri: citation } }] },
          }] });
          if (url === citation) return new Response(null, { status: 302, headers: { Location: sourceUrl } });
          return new Response("Acme AI Engineer 广州 招聘：负责生产 AI 服务和工程平台。");
        },
      },
    );
    expect(requests).toHaveLength(3);
    expect(requests[0].url).toBe("https://model.example/v1beta/models/gemini-3.8-flash-high:generateContent");
    expect(JSON.parse(String(requests[0].init?.body)).tools).toEqual([{ googleSearch: {} }]);
    expect(requests.slice(1).every(({ init }) => !new Headers(init?.headers).has("Authorization"))).toBe(true);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].sourceVerified).toBe(true);
  });

  it("rejects Gemini text without actual search grounding", async () => {
    await expect(collectWebSearchPlan(
      { id: "web-guangzhou-1", city: "广州", roles: ["AI"], name: "广州 AI" },
      { baseUrl: "https://model.example/v1", model: "gemini-3.8-flash-high", apiFormat: "gemini", key: "test", requestTimeoutMs: 10000,
        fetchImpl: async () => Response.json({ candidates: [{ content: { parts: [{ text: "[]" }] } }] }),
      },
    )).rejects.toThrow("未执行网页搜索");
  });

  it("does not follow a search citation redirect into the private network", async () => {
    let calls = 0;
    const result = await collectWebSearchPlan(
      { id: "web-guangzhou-1", city: "广州", roles: ["AI"], name: "广州 AI" },
      { baseUrl: "https://model.example/v1", model: "gemini-3.8-flash-high", apiFormat: "gemini", key: "test", requestTimeoutMs: 10000,
        fetchImpl: async () => {
          calls += 1;
          if (calls === 1) return Response.json({ candidates: [{ content: { parts: [{ text: "[]" }] }, groundingMetadata: { webSearchQueries: ["jobs"], groundingChunks: [{ web: { uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/test" } }] } }] });
          return new Response(null, { status: 302, headers: { Location: "http://127.0.0.1/admin" } });
        },
      },
    );
    expect(calls).toBe(2);
    expect(result.items).toEqual([]);
  });

  it("keeps only jobs whose public page confirms the planned city", async () => {
    const sourceUrl = "https://93.184.216.34/jobs/ai-1";
    const jobs = [
      {
        title: "AI Engineer",
        company: "Acme",
        city: "广州",
        education: null,
        graduationYear: null,
        workMode: null,
        industry: "AI",
        description: "Build production AI services and maintain the engineering platform.",
        applicationEmail: null,
        applicationUrl: sourceUrl,
        sourceName: "Acme careers",
        sourceUrl,
        publishedAt: "2026-09-03T00:00:00Z",
        updatedAt: null,
        expiresAt: null,
      },
      {
        title: "Backend Engineer",
        company: "Acme",
        city: "深圳",
        education: null,
        graduationYear: null,
        workMode: null,
        industry: "Backend",
        description: "Build reliable backend services and maintain the engineering platform.",
        applicationEmail: null,
        applicationUrl: "https://93.184.216.34/jobs/backend-1",
        sourceName: "Acme careers",
        sourceUrl: "https://93.184.216.34/jobs/backend-1",
        publishedAt: "2026-09-03T00:00:00Z",
        updatedAt: null,
        expiresAt: null,
      },
    ];
    let call = 0;
    const result = await collectWebSearchPlan(
      { id: "web-guangzhou-1", city: "广州", roles: ["AI"], name: "广州 AI" },
      {
        baseUrl: "https://model.example/v1",
        model: "catalog-model",
        key: "server-only-key",
        requestTimeoutMs: 10000,
        fetchImpl: async () => {
          call += 1;
          if (call === 1) {
            return new Response(JSON.stringify({
              output: [
                { type: "web_search_call", status: "completed", action: { url: sourceUrl } },
                { type: "message", content: [{ type: "output_text", text: JSON.stringify(jobs) }] },
              ],
            }), { status: 200 });
          }
          return new Response("Acme AI Engineer 广州 招聘：负责生产 AI 服务和工程平台。", { status: 200 });
        },
      },
    );
    expect(result.fetchedCount).toBe(2);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ title: "AI Engineer", city: "广州", sourceVerified: true });
  });
});

it("requires the cited job path and identifiers and reuses a page across roles", async () => {
  const sourceUrl = "https://careers.example.test/jobs?id=1";
  const job = { title: "AI Engineer", company: "Acme", city: "广州", description: "Build production AI services and maintain engineering systems.",
    applicationUrl: sourceUrl, sourceName: "Acme careers", sourceUrl };
  const jobs = [job, { ...job, title: "QA Engineer" }, { ...job, sourceUrl: sourceUrl + "2" },
    { ...job, sourceUrl: "https://careers.example.test/other?id=1" }];
  const calls: string[] = [];
  const results = await collectWebSearchPlan({ id: "fixture", city: "广州", roles: ["AI"], name: "广州 AI" }, {
    baseUrl: "https://model.example/v1", model: "catalog", key: "fixture", requestTimeoutMs: 10000,
    fetchImpl: async input => {
      calls.push(String(input));
      if (calls.length === 1) return Response.json({ output: [
        { type: "web_search_call", status: "completed", action: { url: sourceUrl + "&utm_source=search#roles" } },
        { type: "message", content: [{ type: "output_text", text: JSON.stringify(jobs) }] },
      ] });
      return new Response("Acme 广州 AI Engineer 与 QA Engineer");
    },
  });
  expect(results.items.map(job => job.title)).toEqual(["AI Engineer", "QA Engineer"]);
  expect(calls.slice(1)).toEqual([sourceUrl]);
});
