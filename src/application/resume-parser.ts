import { vocabulary } from "@/domain/insights";
import mammoth from "mammoth";
import { pathToFileURL } from "node:url";
import path from "node:path";

export const RESUME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
] as const;

export async function extractResumeText(bytes: Buffer, mimeType: string) {
  if (mimeType === "text/plain") return bytes.toString("utf8");
  if (mimeType.includes("wordprocessingml")) {
    const result = await mammoth.extractRawText({ buffer: bytes });
    return result.value;
  }
  if (mimeType === "application/pdf") {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(process.cwd(), "node_modules", "pdfjs-dist", "legacy", "build", "pdf.worker.mjs")).href;
    const loading = pdfjs.getDocument({ data: new Uint8Array(bytes), useWorkerFetch: false });
    try {
      const document = await loading.promise;
      const pages: string[] = [];
      for (let pageNumber = 1; pageNumber <= Math.min(document.numPages, 30); pageNumber++) {
        const page = await document.getPage(pageNumber);
        const content = await page.getTextContent();
        pages.push(content.items.map((item) => "str" in item ? item.str : "").join(" "));
      }
      return pages.join("\n");
    } finally {
      await loading.destroy();
    }
  }
  throw new Error("不支持的简历格式");
}

const first = (text: string, pattern: RegExp) => text.match(pattern)?.[1]?.trim() || "";

export function structureResume(text: string) {
  const normalized = text.replace(/\0/g, " ").replace(/[ \t]+/g, " ");
  const SKILL_LIST = [
    "Python", "Java", "JavaScript", "TypeScript", "Golang", "Go", "C++", "C#", "Rust", "PHP", "Kotlin", "Swift", "Scala", "MATLAB", "R",
    "PyTorch", "TensorFlow", "机器学习", "深度学习", "大模型", "NLP", "计算机视觉", "推荐系统", "边缘计算", "通信",
    "Spring Boot", "Spring", "MyBatis", "Gin", "Node.js", "React", "Vue", "Django", "Flask", "FastAPI",
    "MySQL", "PostgreSQL", "MongoDB", "Redis", "Kafka", "RabbitMQ", "Elasticsearch", "SQL",
    "Docker", "Kubernetes", "K8s", "Linux", "Nginx", "gRPC", "RESTful", "微服务", "云原生", "Git",
  ];
  const skills = [...new Set([...SKILL_LIST, ...vocabulary])].filter((skill) => {
    // Latin skills use word boundaries so "Java" ≠ "JavaScript", "Go" ≠ "google", "SQL" ≠ "MySQL".
    if (/[a-zA-Z]/.test(skill[0])) {
      const esc = skill.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`(?<![a-z0-9])${esc}(?![a-z0-9])`, "i").test(normalized);
    }
    return normalized.includes(skill); // Chinese skills
  });
  const year = first(normalized, /(?:毕业|届|graduat\w*)[^\d]{0,8}(20\d{2})/i) || first(normalized, /(20\d{2})\s*(?:年毕业|届)/) || first(normalized, /20\d{2}\.\d{1,2}\s*[–—-]\s*(20\d{2})\.\d{1,2}\s+[^\n]{0,40}(?:大学|学院)/);
  // Name: labelled (姓名/Name)，or a leading Chinese name followed by an English name / pipe (common CV header).
  const name =
    first(normalized, /(?:姓名|Name)\s*[:：]?\s*([^\n,，;；|｜]{2,20})/i) ||
    first(normalized, /^\s*([一-龥]{2,4})\s+[A-Z][a-zA-Z]/) ||
    first(normalized, /^\s*([一-龥]{2,4})\s*[|｜/]/) ||
    first(normalized, /^\s*([一-龥]{2,4})\s+[A-Z][A-Za-z ]{2,30}(?:\n|联系方式|Contact)/);
  // Phone: allow spaces/dashes between digit groups and an optional +86 prefix, then keep only digits.
  const phone = (
    first(normalized, /(?<!\d)(1[3-9]\d(?:[\s-]?\d){8})(?!\d)/) ||
    first(normalized, /(?:电话|手机|Tel|Phone|Mobile)\s*[:：]?\s*((?:\+?86[\s-]?)?1[3-9]\d(?:[\s-]?\d){8})/i)
  ).replace(/\D/g, "").replace(/^86/, "");
  const educationLineMajor = first(normalized, /(?:大学|学院)\s*\/\s*([^/\n]{2,30})\s*\/\s*(?:本科|硕士|博士)/);
  return {
    name,
    email: first(normalized, /([\w.+-]+@[\w.-]+\.[A-Za-z]{2,})/),
    phone,
    city: first(normalized, /(?:现居|所在城市|城市|City)\s*[:：]?\s*([^\s,，;；]{2,12})/i),
    education: /博士|PhD/i.test(normalized) ? "博士" : /硕士|研究生|master/i.test(normalized) ? "硕士" : /本科|学士|bachelor/i.test(normalized) ? "本科" : "",
    school: first(normalized, /([一-龥]{2,20}(?:大学|学院))/),
    major: educationLineMajor || first(normalized, /(?:专业|Major)\s*[:：]?\s*([^\n,，;；]{2,30})/i),
    graduationYear: year ? Number(year) : undefined,
    skills,
    summary: normalized.trim().slice(0, 6000),
  };
}
