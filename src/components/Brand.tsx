export function Mark() {
  return <svg width="34" height="34" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <rect width="40" height="40" rx="12" fill="#2948ce" />
    <path fill="#fff" d="M6 18 33 8 21 33l-3-11 9-9-12 7z" />
    <path fill="#bcd2ff" d="m18 22 9-9-12 7 1 9z" />
  </svg>;
}
export function Brand({ href = "/welcome" }: { href?: string }) {
  return <a className="jp-brand" href={href}><Mark />JobPilot</a>;
}
export function SiteHeader() {
  return <header className="jp-public-head"><Brand /><nav aria-label="产品导航">
    <a href="/welcome#try">体验分析</a><a href="/plans">功能与价格</a><a className="jp-btn" href="/invite">进入工作台</a>
  </nav></header>;
}
export function SiteFooter({ name, email, filing }: { name: string; email: string; filing: string }) {
  return <footer className="jp-footer"><span>© {new Date().getFullYear()} {name || "JobPilot"}</span>
    {filing && <a href="https://beian.miit.gov.cn/" rel="noreferrer">{filing}</a>}
    <a href="/privacy">隐私说明</a><a href="/terms">服务条款</a>
    {email && <a href={"mailto:" + email}>联系支持</a>}</footer>;
}
