import { services } from "@/domain/controls";
import { ArrowRight, Bookmark, CalendarClock, ListChecks, Send, ShieldCheck } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/Brand";
import { LocalDemo } from "@/components/LocalDemo";
import { operator } from "@/infrastructure/plans";

export const dynamic = "force-dynamic";

export default function Welcome() {
  const features = services();
  return <div className="jp-public"><SiteHeader/>
    <main>
      <section className="jp-hero">
        <div className="jp-copy">
          <div className="jp-kicker"><span className="jp-dot"/> 个人求职工作台</div>
          <h1>每一个机会，<br/>都有<span>下一步。</span></h1>
          <p>收好感兴趣的职位，对照简历找到差距，安排投递和面试。打开 JobPilot，就知道今天该跟进什么。</p>
          <div className="jp-actions"><a className="jp-btn" href="/invite">开始整理求职 <ArrowRight size={18}/></a>
            <a className="jp-outline" href="#try">先体验岗位分析</a></div>
          <small><ShieldCheck size={16}/> {features.delivery ? "投递前逐项确认，简历不会自动公开" : "个人看板默认私密，简历不会自动公开"}</small>
        </div>
        <div className="jp-flight" aria-label="跟进清单示意">
          <svg className="jp-route" viewBox="0 0 520 440" aria-hidden="true">
            <path d="M-10 350C150 380 30 94 175 81 S400 168 351 177 S301 107 417 61" fill="none" stroke="#5570e2" strokeWidth="2" strokeDasharray="6 7"/>
            <g transform="translate(391 25) rotate(7)"><path d="M0 41 89 0 59 83 39 49z" fill="#2849d9"/><path d="M39 49 89 0 30 44 32 70z" fill="#94adff"/><path d="m32 70 7-21 9 15z" fill="#1e3387"/></g>
          </svg>
          <div className="jp-paper">
            <div className="jp-line"><strong>我的跟进清单</strong><span>示例</span></div>
            <div className="jp-preview-item"><i><Bookmark/></i><div><b>收藏心仪职位</b><small>保留原始链接和职位描述</small></div><span>已收藏</span></div>
            <div className="jp-preview-item"><i><ListChecks/></i><div><b>核对岗位要求</b><small>补充项目中可量化的成果</small></div><span>待准备</span></div>
            <div className="jp-preview-item"><i><CalendarClock/></i><div><b>确认面试时间</b><small>将下一步加入日历</small></div><span>待跟进</span></div>
          </div>
        </div>
      </section>
      <div className="jp-features">
        <article><Bookmark/><h2>找到职位，随时保存</h2><p>{features.catalog ? "手动添加看到的机会，或从岗位库收藏。职位换一批，笔记依然保留。" : "记下职位链接、工作地点和薪资范围。打开看板，就能继续上次的准备。"}</p></article>
        <article><Send/><h2>{features.delivery ? "投给谁，由你决定" : "按岗位准备面试"}</h2><p>{features.delivery ? "核对收件人和简历版本后，再确认发送邮件。" : "对照你保存的职位要求，找到简历中可以补充的项目和经历。"}</p></article>
        <article><CalendarClock/><h2>从初筛跟到录用</h2><p>把下次联系、面试和答复日期放进看板。阶段变化有记录，复盘时有据可查。</p></article>
      </div>
      <LocalDemo/>
    </main>
    <SiteFooter {...operator()}/>
  </div>;
}
