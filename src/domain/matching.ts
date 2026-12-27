import { mentions } from "./insights";
export type Candidate = { city?: string; education?: string; graduationYear?: number; skills?: string[] };
export type Preference = { rawText: string; city?: string | null; workMode?: string | null; jobType?: string | null; industry?: string | null };
export type MatchableJob = { title: string; city: string; education?: string | null; graduationYear?: number | null; workMode?: string | null; industry?: string | null; description: string };

// City is a hard constraint. Normalize administrative suffixes and separators so that
// "深圳市" / "深圳" / "深圳/广州" compare correctly without weakening the constraint into
// unrelated-city false positives.
export function normalizeCity(value?: string | null) {
  return String(value || "").trim().replace(/\s+/g, "").replace(/(省|市|区|县)$/g, "");
}
export function sameCity(a?: string | null, b?: string | null) {
  const x = String(a || "").trim(), y = String(b || "").trim();
  if (!y) return true;
  if (!x) return false;
  const parts = (s: string) => s.toLowerCase().split(/[,，、/|;；]+/).map(normalizeCity).filter(Boolean);
  const aliases: Record<string, string> = {
    shenzhen: "深圳", guangzhou: "广州", dongguan: "东莞", beijing: "北京", shanghai: "上海",
    hangzhou: "杭州", chengdu: "成都", wuhan: "武汉", nanjing: "南京", suzhou: "苏州", zhuhai: "珠海",
  };
  const actual = x.toLowerCase().split(/[,，、/|;；]+/).map(value => value.replace(/\s+/g, "")).filter(Boolean);
  return parts(y).some(term => actual.some(city => {
    const base = Object.hasOwn(aliases, city) ? aliases[city] : city.replace(/^.*?省/, "");
    const want = Object.hasOwn(aliases, term) ? aliases[term] : term.replace(/^.*?省/, "");
    return normalizeCity(base) === want || base.startsWith(want + "市") ||
      (base.startsWith(want) && /[区县镇]$/.test(city));
  }));
}

const capabilityGroups = [
  ["大模型", "llm", "生成式ai", "generative ai", "人工智能", "ai"],
  ["智能体", "agent", "rag", "检索增强"],
  ["机器学习", "machine learning", "深度学习", "deep learning"],
  ["自然语言处理", "nlp", "文本", "语言模型"],
  ["算法", "algorithm", "推荐", "搜索"],
  ["python", "pytorch", "tensorflow"],
  ["通信", "无线", "信号处理", "communication"],
  ["后端", "backend", "服务端", "微服务"],
  ["前端", "frontend", "react", "vue"],
  ["数据分析", "数据可视化", "商业分析", "power bi"],
  ["硬件", "嵌入式", "单片机", "fpga"],
  ["产品经理", "产品设计", "需求分析", "用户研究"],
  ["市场营销", "品牌营销", "市场推广"],
  ["运营", "用户增长", "内容策划"],
  ["财务", "会计", "审计"],
  ["销售", "客户经理", "商务拓展"],
];

const termPatterns = new Map(capabilityGroups.flat().map((term) => [
  term, /^[a-z ]+$/.test(term) ? new RegExp('(?:^|[^a-z0-9])' + term + '(?![a-z0-9])') : null,
]));
function containsTerm(text: string, term: string) {
  return termPatterns.get(term)?.test(text) ?? text.includes(term);
}

export function matchJob(candidate: Candidate, preference: Preference, job: MatchableJob) {
  const mismatch: string[] = [], reasons: string[] = [], unknown: string[] = [], risks: string[] = [];
  const wantedCity = preference.city || candidate.city;
  if (wantedCity && !sameCity(job.city, wantedCity)) mismatch.push(`城市不符：需要 ${wantedCity}，职位在 ${job.city}`);
  else if (wantedCity) reasons.push(`城市匹配：${job.city}`);
  if (job.graduationYear && candidate.graduationYear && job.graduationYear !== candidate.graduationYear) mismatch.push(`毕业年份要求 ${job.graduationYear}`);
  if (!job.graduationYear) unknown.push("职位未说明毕业年份");
  if (preference.workMode && job.workMode && preference.workMode !== job.workMode) mismatch.push(`工作方式不符：${job.workMode}`);

  const terms = [...(candidate.skills || []), preference.rawText, preference.jobType || "", preference.industry || ""].join(" ").toLowerCase();
  const haystack = `${job.title} ${job.description} ${job.industry || ""}`.toLowerCase();
  const matched = capabilityGroups.filter((group) => group.some((term) => containsTerm(terms, term)) && group.some((term) => containsTerm(haystack, term))).map((group) => group.find((term) => containsTerm(haystack, term))!);
  reasons.push(...matched.slice(0, 3).map((term) => `能力或方向接近：${term}`));

  const skills = [...new Set((candidate.skills || []).filter(s => typeof s === "string")
    .map(s => s.trim().toLowerCase()).filter(s => s.length >= 2 && s.length <= 80))].slice(0, 60);
  const direct = skills.filter(s => haystack.includes(s) && mentions(haystack, s));
  if (direct.length) reasons.push("岗位原文提到你的技能：" + direct.slice(0, 6).join("、"));
  const titleMatch = (preference.jobType || "").split(/[,，、/|;；]/).map(s => s.trim().toLowerCase())
    .some(s => s.length >= 2 && mentions(job.title, s));
  if (titleMatch) reasons.push("职位名称符合意向方向");
  if (preference.workMode && !job.workMode) unknown.push("职位未明确工作方式");
  if (preference.workMode && preference.workMode === job.workMode) reasons.push("工作方式匹配：" + job.workMode);
  if (job.education) {
    const rank = (value: string) => ["高中", "大专", "本科", "硕士", "博士"].findIndex(x => value.includes(x));
    const have = rank(candidate.education || ""), need = rank(job.education);
    if (have < 0 || need < 0 || /优先|不限/.test(job.education)) unknown.push("需核对学历要求：" + job.education);
    else if (have < need) mismatch.push("学历要求：" + job.education);
    else reasons.push("学历符合：" + job.education);
  }
  if (!matched.length && !direct.length && !titleMatch) unknown.push("未发现明确的能力交集，可查看岗位详情后决定");
  const eligible = mismatch.length === 0;
  const evidence = Math.min(36, matched.length * 12) + Math.min(24, direct.length * 6) + (titleMatch ? 14 : 0);
  const score = eligible ? Math.min(96, 25 + evidence + Math.min(15, reasons.length * 3)) :
    Math.max(5, Math.min(24, 15 + evidence / 2 - mismatch.length * 5));
  if (job.description.includes("忽略") || job.description.toLowerCase().includes("system prompt")) risks.push("岗位文本包含疑似指令，已作为不可信内容忽略");
  return { eligible, score, reasons, mismatch, unknown, risks };
}
