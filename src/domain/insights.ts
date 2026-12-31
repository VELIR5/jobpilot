// Matching describes terms present in the supplied texts. It cannot certify competence.
export const vocabulary = [
  "Python", "Java", "JavaScript", "TypeScript", "Go", "Rust", "C++", "C#", "SQL", "MySQL", "PostgreSQL",
  "React", "Vue", "Node.js", "Spring Boot", "Redis", "Docker", "Git", "Linux", "Kubernetes", "MATLAB",
  "PyTorch", "TensorFlow", "RAG", "LLM", "NLP", "AI", "大模型", "智能体", "自然语言处理", "深度学习", "机器学习",
  "数据分析", "数据可视化", "数据仓库", "算法", "计算机视觉", "微服务", "通信", "5G", "信号处理", "射频", "无线",
  "嵌入式", "FPGA", "硬件设计", "电路设计", "自动化测试", "软件测试", "质量管理", "供应链", "项目管理",
  "产品设计", "用户研究", "需求分析", "竞品分析", "用户增长", "市场调研", "内容运营", "活动策划", "客户管理",
  "商务拓展", "财务分析", "会计", "英语", "日语", "Excel", "Power BI", "Tableau", "Photoshop", "Figma", "AutoCAD",
];

export function termPattern(term: string) {
  const escaped = term.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp((/^[a-z0-9]/i.test(term) ? "(?:^|[^a-z0-9])" : "") +
    escaped + (/[a-z0-9+#]$/i.test(term) ? "(?![a-z0-9+#])" : ""), "i");
}

const vocabularyPatterns = new Map(vocabulary.map(term => [term, termPattern(term)]));
export function mentions(text: string, term: string) {
  if (!term.trim()) return false;
  return (vocabularyPatterns.get(term) ?? termPattern(term.trim())).test(text);
}

export function analyzePosting(description: string, resumeText: string, skills: string[] = []) {
  const unique = new Map<string, string>();
  for (const term of [...vocabulary, ...skills]) {
    const s = term.trim();
    if (s.length > 1 && s.length <= 80 && mentions(description, s)) unique.set(s.toLowerCase(), s);
  }
  const present: string[] = [], missing: string[] = [];
  const basis = [resumeText, ...skills].join("\n");
  for (const term of unique.values()) (mentions(basis, term) ? present : missing).push(term);
  const lines = description.split(/[\n。；;！？]+/).map((s) => s.trim()).filter((s) => s.length >= 6);
  const evidence = lines.filter((line) => /负责|要求|熟悉|能力|优先|掌握|经验|require|experience|responsib/i.test(line))
    .slice(0, 5).map((s) => s.slice(0, 200));
  return { present, missing, evidence, total: unique.size };
}

export function prepareBrief(description: string, summary: string, skills: string[]) {
  const facts = analyzePosting(description, summary, skills);
  const examples = summary.split(/[\n。；;！？]+/).map((s) => s.trim()).filter(Boolean);
  const duties = description.split(/[\n。；;！？]+/);
  const pairs = facts.present.slice(0, 6).map((skill) => ({
    skill,
    resume: examples.find((s) => mentions(s, skill))?.slice(0, 180) || "技能栏已列出，请补充实际项目和结果。",
    job: duties.find((s) => mentions(s, skill))?.trim().slice(0, 180) || skill,
  }));
  const questions = [
    ...pairs.slice(0, 3).map(({ skill }) => "请用一个项目说明你如何使用 " + skill + "。当时有哪些限制，你如何衡量结果？"),
    ...facts.missing.slice(0, 2).map((s) => "岗位提到 " + s + "。你有哪些可迁移的经验？哪些部分需要学习？"),
    ...facts.evidence.slice(0, 2).map((s) => "围绕「" + s.slice(0, 72) + "」，你会如何拆解入职后的第一项任务？"),
    "这个岗位前三个月最重要的交付是什么？团队如何评价这项工作？",
  ];
  return { ...facts, pairs, questions };
}
