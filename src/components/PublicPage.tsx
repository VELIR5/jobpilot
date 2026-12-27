import { SiteFooter, SiteHeader } from "./Brand";
import { operator } from "@/infrastructure/plans";

export function PublicPage({ title, children }: { title: string; children: React.ReactNode }) {
  const op = operator();
  return <div className="jp-public"><SiteHeader/><main className="jp-legal">
    <h1>{title}</h1>
    {children}
    <section><h2>运营与联系</h2>
      <p>{op.name || "当前为自行部署版本，运营方尚未登记名称。"} {op.email && <a href={"mailto:" + op.email}>{op.email}</a>}</p>
      {op.details && <a href={op.details} target="_blank" rel="noreferrer">查看运营方的数据处理、跨境说明与服务规则</a>}
    </section>
  </main><SiteFooter {...op}/></div>;
}
