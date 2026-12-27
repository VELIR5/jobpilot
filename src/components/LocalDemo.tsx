"use client";
import { useState } from "react";
import { ArrowRight, CheckCircle2, LockKeyhole } from "lucide-react";
import { analyzePosting } from "@/domain/insights";

export function LocalDemo() {
  const [job, setJob] = useState("");
  const [resume, setResume] = useState("");
  const [result, setResult] = useState<ReturnType<typeof analyzePosting> | null>(null);
  function example() {
    setJob("负责企业知识库检索服务，熟悉 Python、RAG 和 SQL，有 Docker 部署经验优先。");
    setResume("使用 Python 和 SQL 清洗产品数据，用 RAG 构建团队知识库。");
    setResult(null);
  }
  return <section className="jp-demo" id="try">
    <div className="jp-section-title"><div><span className="jp-kicker">免费体验</span>
      <h2>简历里写到了哪些岗位要求？</h2></div>
      <button className="jp-text-btn" onClick={example}>填入示例文本</button></div>
    <form onSubmit={(event) => { event.preventDefault(); setResult(analyzePosting(job, resume)); }}>
      <div className="jp-columns">
        <label>职位描述<textarea value={job} required maxLength={16000} minLength={8} onChange={e => { setJob(e.target.value); setResult(null); }} placeholder="粘贴岗位职责和任职要求" /></label>
        <label>个人经历<textarea value={resume} required maxLength={10000} minLength={5} onChange={e => { setResume(e.target.value); setResult(null); }} placeholder="粘贴与职位有关的经历，可省略姓名与联系方式" /></label>
      </div>
      <div className="jp-line"><small><LockKeyhole size={15} /> 这里的文字仅在当前浏览器处理，刷新后清空。</small>
        <button className="jp-btn" disabled={!job.trim() || !resume.trim()}>对照关键词 <ArrowRight size={17}/></button></div>
    </form>
    {result && <div className="jp-result" role="status">
      {result.total ? <><h3>识别到 {result.total} 个关键词，经历中提到 {result.present.length} 个</h3>
        <div className="jp-chips">{result.present.map(t => <span key={t}><CheckCircle2 size={14}/>{t}</span>)}
        {result.missing.map(t => <span className="jp-amber" key={t}>未提到 · {t}</span>)}</div>
        <p>只补充你实际做过的内容。关键词来自内置词表，不能预测录用结果。</p></> :
        <p>内置词表没有识别到相关关键词，建议直接核对原文中的职责、经验和成果要求。</p>}
    </div>}
  </section>;
}
