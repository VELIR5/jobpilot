import { PublicPage } from "@/components/PublicPage";
export const dynamic = "force-dynamic";
export const metadata = { title: "服务条款" };
export default function Terms() {
  return <PublicPage title="服务条款">
    <p>版本 v1 · 使用前请核对本页运营方信息与<a href="/privacy">隐私说明</a>。</p>
    <section><h2>服务范围</h2><p>JobPilot 帮你整理职位、对照简历、记录进度和准备面试。岗位来源和招聘计划可能变化，匹配分是基于文字和条件的辅助判断，不保证岗位持续有效、邮件送达、面试或录用。</p></section>
    <section><h2>你的选择</h2><p>请使用本人邮箱，仅上传有权处理的资料。发送前核对岗位、附件、正文和收件人。禁止冒用他人身份、批量发送骚扰邮件或违反招聘网站规则。系统可能限制异常频率。</p></section>
    <section><h2>付费与退款</h2><p>若运营方开启销售，Pro 为一次性购买 30 天的岗位准备工具，不自动续费。以确认订单展示的人民币金额为准，支付核实后开始计时。基础看板和账户数据导出保持免费。我们不按录用结果收费。</p>
      <p>重复扣款、付款未开通、服务不可用或其他退款问题，请将订单号发送至下方支持邮箱。运营方核实后按适用规则处理并通过原渠道退款。全额退款后对应权益结束。注销前请先处理未决订单并保存凭证。法定消费者权益不受本条限制。</p></section>
  </PublicPage>;
}
