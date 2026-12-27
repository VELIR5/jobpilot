import { services } from "@/domain/controls";
import { PublicPage } from "@/components/PublicPage";
import { offer } from "@/infrastructure/plans";
import { Check } from "lucide-react";
export const dynamic = "force-dynamic";
export const metadata = { title: "功能与价格" };
export default function Plans() {
  const sales = offer(), included = process.env.JOBPILOT_SALES !== "1";
  return <PublicPage title="功能与价格">
    <p>先用免费工具安排求职，再决定是否需要更细的准备材料。</p>
    <div className="jp-columns">
      <section className="jp-box"><h2>基础版</h2><h3>免费</h3>
        {["职位收藏与跟进看板", "简历与岗位关键词对照", "日历提醒与个人数据导出", services().catalog ? "核对岗位来源与投递记录" : "私人笔记与阶段历史"].map(s => <p key={s}><Check size={16}/> {s}</p>)}
        <a href="/invite" className="jp-outline">进入工作台</a>
      </section>
      <section className="jp-box jp-plus"><h2>JobPilot Pro</h2>
        <h3>{sales ? "¥" + (sales.price / 100).toFixed(2) + " / 30 天" : included ? "本站已包含" : "暂未开放购买"}</h3>
        {["基础版全部功能", "逐项对照简历与岗位原文", "根据技能差距整理面试问题", "打印或保存岗位准备清单"].map(s => <p key={s}><Check size={16}/> {s}</p>)}
        <a className="jp-btn" href={sales ? "/profile" : "/tracker"}>{sales ? "查看订单与开通方式" : "进入求职看板"}</a>
      </section>
    </div>
    <p>付费版为单次购买，不自动续费。个人数据可随时导出。详见<a href="/terms">服务条款与退款说明</a>。</p>
  </PublicPage>;
}
