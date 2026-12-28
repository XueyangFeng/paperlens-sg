import {useState} from "react";
import {FileSignature,CheckCircle2,Send,Download,LoaderCircle} from "lucide-react";
import {teacher,pledgeTerms} from "./integrity";
import type {Report} from "./checks";

export function Signature({title,student,local,submit,mai}:{title:string,mai?:boolean,student?:string,local:boolean,submit:(signer:string)=>void}){
 const [signer,set]=useState(""),[accepted,check]=useState(false);
 const matches=!student||signer.trim()===student.trim();
 const valid=/^[\p{L}\p{M}·. '’-]+$/u.test(signer)&&/\p{L}/u.test(signer);
 return <form className="signature" onSubmit={e=>{e.preventDefault();if(valid&&matches&&accepted)submit(signer.trim())}}>
  <p className="pledgeTitle">《{title}》</p>
  <ol>{pledgeTerms.map(t=><li key={t}>{t}</li>)}</ol>
  <details><summary>检测授权与材料使用说明</summary>
   <p>本次 AI 检测会消耗 API 额度。{mai?"本机 MAI LLM Proxy 将调用远程模型处理":"OpenAI 将处理"}主论文、核算记录和对照材料，PDF 会发送原文件。{student&&"代码包将归档，源码片段也会一并发送。"}{local&&<>原稿和报告保存在{mai?"本机":"新加坡"}，本人和管理员可查阅。提取的题名、DOI 或 arXiv 编号将提交给学术数据库核验。发送给老师前还需本人确认。</>}</p>
  </details>
  <label>学生签名<input autoComplete="off" value={signer} onChange={e=>set(e.target.value)} placeholder={student?"输入项目学生姓名「"+student+"」":"请输入本人真实姓名"} required maxLength={60}/></label>
  {signer&&(!valid||!matches)&&<small role="alert">{!valid?"请填写有效姓名。":"请与项目学生姓名保持一致。"}</small>}
  <label className="consent"><input type="checkbox" required checked={accepted} onChange={e=>check(e.target.checked)}/>本人已阅读并签署以上承诺书，授权本次 AI 检测及书目核验。</label>
  <button disabled={!valid||!matches||!accepted} className="primary start"><FileSignature/>签署并开始检测</button>
 </form>
}

const time=(t:number)=>new Date(t).toLocaleString("zh-CN",{hour12:false,timeZone:"Asia/Shanghai"})+" 北京时间";
export function SubmissionStatus({report:r,id,issue,admin}:{report:Report,id:string,issue:string,admin:boolean}){
 const [busy,setBusy]=useState(false),[sent,setSent]=useState<number>(),[message,show]=useState("");
 const p=r.pledge,sentAt=sent||r.delivery?.sentAt;
 async function deliver(action:"send"|"draft"){
  if(action==="send"&&!confirm("将《"+r.title+"》的科研诚信承诺书和完整检测报告（两份 PDF）发送至 "+teacher+"，确认发送？"))return;
  setBusy(true);show("");
  try{
   const res=await fetch("/api/submission?id="+id,{method:"POST",headers:{"Content-Type":"application/json","X-Paperlens":"1"},body:JSON.stringify({action})});
   if(!res.ok)throw Error((await res.json() as {error:string}).error);
   if(action==="draft"){
    const url=URL.createObjectURL(await res.blob()),link=document.createElement("a");
    link.href=url;link.download="PaperLens-投稿材料.eml";link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
    show("草稿已下载。请用邮件客户端打开，核对两份附件后发送。");
   }else setSent((await res.json() as {sentAt:number}).sentAt);
  }catch(e){show(e instanceof Error?e.message:"操作失败，请稍后重试。")}finally{setBusy(false)}
 }
 return <section className="card submitStatus screen">
  <div className="between"><div>
   <h2><FileSignature/>投稿前核验</h2>
   <p>{p?"已签署 · "+p.signer:"未签署"}　{issue||"检测通过，高、中、低风险均为 0 项。"}</p>
   {!admin&&<p>收件人　{teacher}　·　科研诚信承诺书和检测报告（PDF）</p>}
  </div>
  {!admin&&(sentAt?<span className="sent"><CheckCircle2/>已发送 · {time(sentAt)}</span>:<div className="actions">
   <button className="primary" disabled={!!issue||busy} onClick={()=>deliver(r.delivery?.configured?"send":"draft")}>{busy?<LoaderCircle className="spin"/>:<Send/>}{busy?"正在准备材料…":"发送给老师"}</button>
   {!issue&&r.delivery?.configured&&<button className="outline" disabled={busy} onClick={()=>deliver("draft")}><Download/>下载邮件草稿</button>}
  </div>)}</div>
  {p&&<details><summary>查看已签署的承诺书</summary><ol>{p.terms.map(t=><li key={t}>{t}</li>)}</ol><p>{p.signer}　{p.email}　{time(p.signedAt)}</p><small>原稿 SHA-256　{p.paperHash}</small></details>}
  {!admin&&!issue&&!r.delivery?.configured&&!sentAt&&<p>站点未配置发信邮箱。点击后将下载含两份附件的邮件草稿，需在邮件客户端完成发送。</p>}
  {message&&<p role="status">{message}</p>}
 </section>
}
