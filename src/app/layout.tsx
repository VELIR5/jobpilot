import type { Metadata } from "next";
import "./globals.css";
import "./workspace.css";

export const metadata: Metadata = {
  title: { default: "JobPilot · 个人求职工作台", template: "%s · JobPilot" },
  description: "保存职位、对照简历、确认投递，跟进每一次面试与录用。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
