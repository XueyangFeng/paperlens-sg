import {highKinds} from "./high-risk";
import {makeSample,sample,scenarios,type Scenario} from "./sample";
export {sample};
import {RiskFeedback,useFeedback} from "./risk-feedback";
import {citationRisk} from "./feedback";
import {Log,Cancel} from "./activity";
import {LabPanel} from "./lab";
import {codeTotal} from "./code-checks";
import {CitationPanel,useCitations} from "./citations";
import {reportData,riskName,warning,labels,meaning,guide,describeFinding,proofHeadings,verdict,plainStatus} from "./report-data";
import {reviewRows,postingIssue} from "./integrity";
import {SubmissionStatus} from "./submission";
import {citationText,withCitations} from "./citation-report";
import {focusItems,audit,levels,eth,sources} from "./audit";
import {useReportView} from "./report-view";
import {Original} from "./original";
import {useState,useEffect} from "react";
import {Download,ChevronDown,Search,FileDown,CheckCircle2,LoaderCircle,AlertTriangle,CircleDashed} from "lucide-react";
import {PaperPrice} from "./costs";
import {groups,checks,sections,type Report} from "./checks";
export const date=(t:number)=>new Date(t).toLocaleString("zh-CN",{hour12:false});
export function save(text:string,name:string,mime="text/plain"){
 const url=URL.createObjectURL(new Blob(["\ufeff",text],{type:mime+";charset=utf-8"}));
 const link=document.createElement("a");link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
export function Catalog({initial=""}:{initial?:string}){
 const [filter,setFilter]=useState(initial),[q,setQ]=useState(""),[method,setMethod]=useState("");
 const visible=groups.filter(g=>!filter||g.section===filter).map(g=>({...g,items:g.items.filter(c=>(!method||c.type===method)&&(g.title+c.code+c.label).toLowerCase().includes(q.toLowerCase()))})).filter(g=>g.items.length);
 return <>
 {<div className="intro"><div><h1>检测清单说明</h1><p>共 {groups.length} 个专题、{checks.length} 项。点击专题查看具体内容。</p></div><button className="outline" onClick={()=>save(groups.flatMap(g=>g.items.map(c=>[g.section,g.title,c.code,c.label,c.type].join(","))).join("\n").replace(/^/,"维度,专题,编号,检查项,核验方式\n"),"论文镜-检查清单.csv","text/csv")}><FileDown/>下载清单</button></div>}
 <div className="card library"><Mapping/></div>
 <section className="card library feedbackExamples"><h2>误报反馈示例</h2><p>以下为复核反馈示例，说明检查项需要结合图表用途、实际条件与论文设定判断。</p>
 {[ ["E04","该处曲线为柱状图，不适合用“三个点这样的形状很容易经放大和平移重合”作为判断依据；柱状图不需要做整体抬高、缩放或翻转检测。"], ["R08","退化或边界情形的判断过于严苛。“组损失波动为零时仍需作除法”在实际情形中几乎不可能发生。"], ["F01","此处为 problem setting 示意图，不需要检查“完全相同的画面经裁剪、调色后的重复”。"], ["R10","理论分析可能基于特定假设，不必要求其完美覆盖实际算法。"], ["R12","构造的反例不符合论文设定中的实际意义。"] ].map(([code,reason])=><article key={code}><strong>{code} · 误报</strong><p>{reason}</p></article>)}
 </section>
 <div className="card library">
 <div className="tools"><label className="search"><Search/><input placeholder="搜索项目或编号" value={q} onChange={e=>setQ(e.target.value)}/></label><select value={method} onChange={e=>setMethod(e.target.value)} aria-label="核验方式"><option value="">全部方式</option>{["规则筛查","AI 审阅","外部核验"].map(x=><option key={x}>{x}</option>)}</select></div>
 <div className="tabs">{["",...sections].map(s=><button key={s} className={s===filter?"chosen":""} onClick={()=>setFilter(s)}>{s||"全部"}</button>)}</div>
 {<p className="explain">深度检测包含程序核算和 AI 审阅。参考文献会按条联网核验。原始数据或授权记录缺失时，会在报告中说明原因。</p>}
 {!visible.length&&<p>没有匹配的检查项。</p>}
 {visible.map((g,i)=><details key={g.title+filter+method+q} open={!!q||i===0}><summary>{g.title}<span>{g.items.length} 项 <ChevronDown/></span></summary>{g.items.map(c=><div key={c.code} className="checkline"><small>{c.code}</small><span>{c.label}</span><em>{c.type}</em></div>)}</details>)}
 </div>
 {<p className="source">方法参考 <a href="https://www.sri.inf.ethz.ch/blog/iclr2027-irregularities" rel="noreferrer" target="_blank">ETH Zürich SRI Lab · ICLR 2027 数值异常研究</a>。书目核验还会查询公开的学术数据库。</p>}
 </>
}
type Row=ReturnType<typeof audit>[number];
const tone=(s:string)=>["high","medium","low","clean"][labels.indexOf(s)]||"muted";
const mark=(s:string)=>s==="没问题"||s==="未发现问题"?"✓":levels.includes(s)?"⚠":"·";
const statusName=(s:string)=>s==="规则筛查"?"程序核算":s;
function Mapping({rows}:{rows?:Row[]}){
 return <details className="mapping"><summary>ETH 检测方法对照与公开资料 <ChevronDown/></summary>
 <p>按 ETH Zürich 公开的 8 类方法列出对应检查。仅比对本次提交的材料，不含会议投稿库、付费全文库或原始实验记录。相同结果还需核实是否已说明、是否为主张的唯一独立证据。</p>
 {eth.map(([title,keys,scope],i)=><div key={title}><b>{i+1}. {title}</b><p>{scope}</p><small>{keys.split(" ").map(k=>k+(rows?" "+rows.find(x=>x.code===k)?.status:"")).join(" · ")}</small></div>)}
 <p>{sources.map(([name,url])=><a href={url} key={url} rel="noreferrer" target="_blank">{name} ↗</a>)}</p></details>
}
function Comparison({data}:{data:NonNullable<Report["comparison"]>}){
 return <div className="comparison"><p>{data.summary}</p><p>{data.scope}</p>
 {data.rows.map((x,i)=><section key={x.label}>
 <h3><span className={"tag "+(x.status==="未发现问题"?"clean":"muted")}>{mark(x.status)} {plainStatus(x.status)}</span> {i+1}. {x.label}</h3>
 <small>关联项目　{x.codes}</small>
 <p><b>客户端结果　</b>{x.prior}</p><p><b>复核依据　</b>{x.verified}</p><p><b>判断边界与建议　</b>{x.action}</p></section>)}
 {data.charts?.map(c=><figure key={c.label}><img src={c.src} alt={c.label}/><figcaption>{c.label}</figcaption></figure>)}</div>
}
function FindingCard({row,id,print,children}:{row:Row,id?:string,print?:boolean,children?:React.ReactNode}){
 return <article className="card proof" data-check={row.code}>
 <div className="proofHead"><span className={"tag "+tone(row.status)}>{mark(row.status)} {riskName(row)}</span><small>{row.group} · {row.code} · {!id&&row.hits.some(f=>f.summary)?"AI 审阅示例":statusName(row.type)}</small></div>
 <h3>{row.label}</h3>
 {row.hits.length>0&&!print?<details className="reasonDetails" data-key={"proof-"+row.code}>
  <summary>
   <span className="proofPreview">{row.hits[0].summary||row.brief||row.hits[0].reason||row.note||row.hits[0].evidence}</span>
   <span className="proofToggle"><span className="whenClosed">查看原文、判断依据和复核方法</span><span className="whenOpen">收起详情</span><ChevronDown/></span>
  </summary>
  <ProofDetails row={row} id={id}/>
 </details>:<ProofDetails row={row} id={id} print={print}/>}
 {children}
 </article>
}
function ProofDetails({row,id,print}:{row:Row,id?:string,print?:boolean}){
 return <>
 {!row.hits.length&&<><p className="basis">{row.note}</p>{row.method&&<p>{row.method}</p>}</>}
 {row.hits.map((f,i)=>{
  const {summary,figures,impact,steps,level,details}=describeFinding(row,f);
  return <section className="findingStory" key={i}>
   {row.hits.length>1&&<div className="evidenceTitle">证据 {i+1} / {row.hits.length}　·　{[level,f.highKind].filter(Boolean).join(" · ")}</div>}
   <h4>{proofHeadings[0]}</h4>
   <p className="findingSummary">{summary}</p>
   <h4>{proofHeadings[1]}</h4>
   <div className="findingEvidence">
    {figures.length>0&&<dl className="findingFigures" aria-label="关键数据对照">
     {figures.map(({label,value},n)=><div key={n}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>}
    <p>{f.evidence}</p>
    <div className="findingSource"><span>{f.where}</span>{id&&<Original id={id} where={f.where}/>}</div>
   </div>
   <h4>{proofHeadings[2]}</h4>
   <p>{impact}</p>
   <h4>{proofHeadings[3]}</h4>
   {steps.length===1?<p>{steps[0]}</p>:<ol>{steps.map((step,n)=><li key={n}>{step}</li>)}</ol>}
   <details className="proofNotes" open={print} data-key={"notes-"+row.code+"-"+i}>
    <summary>查看判断依据与核查记录 <ChevronDown/></summary>
    {details.map(({label,text})=><p key={label}><b>{label}</b>　{text}</p>)}
    {i===0&&row.note&&<p className="basis"><b>整项核查</b>　{row.note}</p>}
    <p><b>问题分类</b>　{f.category||"程序识别的异常"}</p>
   </details>
  </section>
 })}
 {row.cleared.length>0&&<details data-key={"excluded-"+row.code}><summary>查看已排除的程序候选 <ChevronDown/></summary>{row.cleared.map((f,i)=><section key={i}><b>{f.where}</b>{id&&<Original id={id} where={f.where}/>}<p>{f.evidence}</p>{f.reason&&<p>复核依据　{f.reason}</p>}</section>)}</details>}
 </>
}
const filters=["全部","有风险",...labels,...highKinds,"审阅中"];
function Elapsed({start}:{start:number}){
 const [time,update]=useState(Date.now);
 useEffect(()=>{const timer=setInterval(()=>update(Date.now()),1000);return ()=>clearInterval(timer)},[]);
 const seconds=Math.max(0,Math.floor((time-start)/1000));
 return <span>已用时 {Math.floor(seconds/60)} 分 {seconds%60} 秒</span>
}
export function Result({r:original,id,pending=false,retry,citations=false,cancel,feedback=false}:{feedback?:boolean,cancel?:()=>Promise<void>,citations?:boolean,r:Report,id?:string,pending?:boolean,retry?:()=>void}){
 const job=useCitations(citations?id:undefined);
 const trial=feedback&&!id&&original===sample;
 const votes=useFeedback(feedback?id:undefined,trial);
 const [scenario,setScenario]=useState<Scenario>(scenarios[0]);
 const r=withCitations(trial?makeSample(scenario):original,job.data);
 const rows=reviewRows(r,pending),flagged=rows.filter(x=>x.hits.length).sort((a,b)=>levels.indexOf(a.status)-levels.indexOf(b.status));
 const {root,picked,pick,q,setQ,filter,setFilter,risk,setRisk}=useReportView(id);
 const trialRow=trial?rows.find(x=>x.code==="E01"):undefined;
 const selected=rows.find(x=>x.code===picked);
 const count=(status:string)=>rows.filter(x=>x.status===status).length;
 const unrelated=rows.filter(x=>x.reason.startsWith("本文不涉及")).length;
 const ai=!!(pending||r.reviewed||/GPT|AI/.test(r.mode)),sampleMode=!id;
 const scope=r.processed?rows:rows.filter(x=>sampleMode?r.ran.includes(x.code):r.ran.includes(x.code)||(ai&&x.type==="AI 审阅"&&(r.version||!!r.reviewed?.includes(x.code)||r.na?.includes(x.code)||r.unknown?.includes(x.code))));
 const done=scope.filter(x=>x.resolved).length,total=scope.length;
 const percent=total?Math.floor(100*done/total):0;
 const waiting=pending&&done===0;
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{if(!pending)return;const timer=setInterval(()=>setNow(Date.now()),5000);return()=>clearInterval(timer)},[pending]);
 const check=r.modelCheck;
 const stale=pending&&now-(check?.at||r.created)>90000;
 const queued=check?.state==="queued";
 const phase=stale?"正在重新确认状态":queued?"模型排队中":!check&&waiting?"等待模型确认":waiting?"模型审阅中":pending&&done===total?"汇总结果中":percent+"%";
 const current=stale?"最近未收到模型状态更新，系统会自动重试":queued?"模型服务已收到任务，正在排队":waiting?(check?"模型正在处理，尚未返回首批结果":"已提交任务，等待模型服务确认"):pending?"已返回 "+done+" 项，正在等待完整报告":job.data?.state==="running"?"正在逐篇核验参考文献":undefined;
 const progress=(r.processed?"全文复核 ":"原记录 ")+done+" / "+total+" 项";
 const [exporting,setExporting]=useState(false),[pdfError,setPdfError]=useState("");
 async function download(){
  setExporting(true);setPdfError("");
  try{const {downloadPDF}=await import("./download-pdf");await downloadPDF(reportData(r,rows,pending,progress,job.data))}
  catch(e){console.error("PDF export failed",e);setPdfError("PDF 生成失败，请检查网络后重试。")}
  finally{setExporting(false)}
 }
 const shown=rows.filter(x=>(x.code+x.group+x.label+x.section).toLowerCase().includes(q.trim().toLowerCase())&&(filter==="全部"||filter==="有风险"&&x.hits.length||x.status===filter||x.highKind===filter));
 const focus=focusItems(r,rows);
 const right=selected?[selected]:risk?rows.filter(x=>x.status===risk||x.highKind===risk):flagged;
 const clickRisk=(s:string)=>{pick("");setQ("");setFilter(s===risk?"全部":s);setRisk(s===risk?"":s)};
 function changeScenario(value:Scenario){
  setScenario(value);pick("");setQ("");setFilter("全部");setRisk("");
 }
 function showTrial(code:string){
  pick(code==="E01"&&!trialRow?.hits.length?code:"");setQ("");setFilter("全部");setRisk("");
  requestAnimationFrame(()=>{
   const card=root.current?.querySelector<HTMLElement>('[data-check="'+code+'"]');
   if(card){
    const details=card.querySelector<HTMLDetailsElement>(".reasonDetails");
    if(details)details.open=true;
    card.tabIndex=-1;
    card.focus({preventScroll:true});
    card.scrollIntoView({block:"start"});
   }
  });
 }
 const cancelled=r.mode.includes("已取消");
 const issue=postingIssue(r,rows,pending?"pending":cancelled?"cancelled":r.mode.includes("未完成")?"failed":"done",job.data);
 const state=cancelled?"已取消":pending?"深度检测中":r.mode.includes("未完成")?"检测未完成":sampleMode?"示例报告":"检测报告";
 return <>
 <div className="intro reportTop"><div><h1>{r.title}</h1><p>{state} · {r.mode.replace(" · 深度检测中","").replace("规则筛查 + ","").replace("规则筛查","历史核算")} {r.created?" · "+date(r.created):""}</p>{id&&citations&&<p><PaperPrice nanoUsd={r.cost?.nanoUsd} pending={pending} usage={r.cost}/></p>}</div>
 <div className="actions">{cancel&&(pending||job.data?.state==="running")&&<Cancel action={async()=>{await cancel();job.reload()}}/>}{retry&&!pending&&<button className="outline" onClick={retry}>用原稿重检</button>}<button className="primary" disabled={exporting||!!(citations&&id&&(!job.data||job.busy))} onClick={download}>{exporting?<LoaderCircle className="spin"/>:<Download/>}{exporting?"正在生成 PDF…":pending||job.data?.state==="running"?"下载当前 PDF":"下载 PDF"}</button></div></div>
 {trialRow&&<section className="card feedbackTrial screen">
  <div><h2>试用高风险分级</h2><p>图 3 的 100 个点都能用随机种子 42 重建。切换下面的假设，看看证据和用途如何影响分级。</p></div>
  <div className="trialCases" role="group" aria-label="图 3 的证据与用途">
   {scenarios.map(v=><button key={v} aria-pressed={v===scenario} onClick={()=>changeScenario(v)}>{v}</button>)}
  </div>
  <div className="trialResult" role="status">
   <span className={"tag "+tone(trialRow.status)}>图 3 · {riskName(trialRow)}</span><p>{trialRow.brief}</p>
   <button className="link" onClick={()=>showTrial("E01")}>查看图 3 依据</button>
  </div>
  <div className="trialLinks"><small>可在卡片上试填「正确」或「误报」，仅当前标签页可见。</small>
   <div className="actions"><button className="link" onClick={()=>showTrial("A01")}>查看均值错误</button><button className="link" onClick={()=>showTrial("B01")}>查看基线重复</button></div>
  </div>
 </section>}
 {id&&citations&&<SubmissionStatus id={id} report={r} issue={issue} admin={location.hash.startsWith("#admin/")}/>}
 {id&&citations&&<div className="card activity">
 <section><div className="between"><h2>检测进度</h2><strong aria-live="polite">{cancelled?"已取消":phase}</strong></div>
 {r.processed&&<div className="stage"><CheckCircle2/>程序检查已完成 · 已核算 {r.ran.length} 项</div>}
 <progress max={total||1} value={waiting?undefined:done} aria-label="全文复核进度"/>
 {waiting&&<p>{stale?"暂时无法确认最新状态，请勿重复提交。":"首批结果返回后，这里会按实际收到的项目数显示百分比。"}</p>}
 <p>{progress}　{pending?<Elapsed start={r.created}/>:cancelled?"仅展示已返回的记录":done===total?"论文审阅结束":"存在未完成项"}</p>
 {r.lab&&<p>代码检测　{r.lab.checks.length+(r.codeReview?.length||0)} / {codeTotal} 项</p>}
 {!!job.data?.rows.length&&<p>引用核验　{job.data.rows.filter(x=>x.status).length} / {job.data.rows.length} 条{job.data.state==="cancelled"?" · 已取消":""}</p>}</section>
 <Log logs={r.events?.length?r.events:[{time:r.created,text:"已建立检测记录 · "+r.ran.length+" 项程序核算"}]} current={current} checked={pending?check?.at:undefined} stale={stale}/>
 </div>}
 {pdfError&&<div role="alert" className="alert">{pdfError}</div>}
 {id&&r.lab&&<><LabPanel blocked={!!issue} lab={r.lab} id={id} review={r.codeReview} pending={pending} failed={r.mode.includes("未完成")}/><h2 className="labReview">论文检测 · {checks.length} 项</h2></>}
 <div className="card verdict"><strong>{cancelled?"本轮检测已取消，未完成项目不计为通过。":!r.version&&!r.comparison?"历史记录未按新标准分级，请重检后判断风险。":verdict(flagged.length,pending,r.mode.includes("未完成"))}</strong><p>{warning} {job.data?.state==="running"&&"参考文献仍在逐条查询，结果会自动更新。"}</p></div>
 <div className="card risks">
 {labels.map((s,i)=><button className={tone(s)+(risk===s?" chosenRisk":"")} key={s} aria-pressed={risk===s} onClick={()=>clickRisk(s)}><span>{i===3?<CheckCircle2/>:i===4?<CircleDashed/>:<AlertTriangle/>}{s}</span><strong>{count(s)}<small> 项</small></strong><small>{meaning[i]}</small></button>)}
 {count("高风险")>0&&<div className="highBreakdown" aria-label="按高风险类型筛选">
  <strong>高风险分类</strong>
  {highKinds.map((k,i)=>{
   const n=rows.filter(x=>x.highKind===k).length;
   return <button key={k} className={i?"errorKind":"patternKind"} disabled={!n} aria-pressed={risk===k} onClick={()=>clickRisk(k)}>{k}<b>{n} 项</b></button>;
  })}
  <small>按证据与影响分级，不判断作者动机。</small>
 </div>}
 <div className="riskFoot"><span>共 {rows.length} 项 · 每项按最高等级计一次{count("审阅中")>0&&" · 其中 "+count("审阅中")+" 项审阅中"}</span><span>不适用 {count("不适用")} 项中，{unrelated} 项本文不涉及，{count("不适用")-unrelated} 项现有材料无法判断</span></div>
 </div>
 {citations&&id&&<CitationPanel job={job}/>}
 <div ref={root} className="auditLayout screen">
 <aside className="card track">
 <div className="trackTop"><div className="between"><h2>{id&&citations?"论文检测步骤":"检测进度"}</h2><strong aria-live="polite">{cancelled?"已取消":phase}</strong></div>
 <progress max={total||1} value={waiting?undefined:done} aria-label="深度检测进度"/>
 <p>{progress}　{pending?<Elapsed start={r.created}/>:done===total?"全文审阅已结束":"存在未完成项"}</p>
 <div className="stage"><CheckCircle2/>{trial?"虚构案例 · 不消耗检测次数":"已解析原稿 · "+r.size.toLocaleString()+" 字符"}</div>
 <div className="stage"><CheckCircle2/>已核算 {r.ran.length} 项数值、图表与文本检查</div>
 {ai&&<div className="stage">{pending?<LoaderCircle className="spin"/>:r.reviewed&&done===total?<CheckCircle2/>:<CircleDashed/>}模型状态 · {pending&&!r.streaming?"等待逐项结果":(r.reviewed?.length||0)+(r.na?.length||0)+(r.unknown?.length||0)+" 项已返回"}</div>}
 <small>全文进度只统计实际返回的项目。程序检查和文献核验单独显示。</small>
 </div>
 <div className="trackTools"><div className="between"><h3>逐项清单 <small>{shown.length} / {rows.length}</small></h3><select aria-label="筛选检查状态" value={filter} onChange={e=>setFilter(e.target.value)}>{filters.map(s=><option key={s}>{s}</option>)}</select></div>
 <label className="search"><Search/><input placeholder="查找编号、专题或检查项" value={q} onChange={e=>setQ(e.target.value)}/></label></div>
 <div className="trackList">{shown.map((x,i)=><div key={x.code}>
 {shown[i-1]?.group!==x.group&&<h4>{x.group}</h4>}
 <button title={riskName(x)} aria-pressed={picked===x.code} onClick={()=>{pick(x.code);setRisk("");document.getElementById("proofs")?.scrollIntoView({block:"start"})}}><small>{x.code}</small><span>{x.label}</span><b className={tone(x.status)}>{mark(x.status)} {x.status}</b></button></div>)}
 {!shown.length&&<p>没有匹配的检查项</p>}</div>
 </aside>
 <div id="proofs">
 <div className="between"><h2>{selected?"检查详情":risk||"风险与判断依据"} <small>{right.length} 项</small></h2>
 {(selected||risk)&&<button className="link" onClick={()=>{setRisk("");setFilter("全部");pick("")}}>查看全部风险</button>}</div>
 {pending&&<p className="notice"><LoaderCircle className="spin"/>{current}。可以关闭页面，稍后从“检测历史”继续查看。</p>}
 {!r.version&&<p className="notice">历史报告已合并连续行并重新分类。旧版未保存逐项依据的检查会标为待重检。新清单需用原稿重检。</p>}
 {!risk&&!selected&&focus.length>0&&<details className="card focusItems" data-key="focus">
 <summary><div><strong>建议重点复核 · {focus.length} 项</strong><p>{focus.map(x=>x.label).join("、")}</p></div><ChevronDown/></summary>
 <p>这些数值或实验条件值得核实。现有材料仍允许其他解释，仅供复核。</p>
 {focus.map(x=><section key={x.code}><h3>{x.label}</h3><p>{x.why}</p><p>{x.next}</p><button className="link" onClick={()=>{pick(x.code);document.getElementById("proofs")?.scrollIntoView()}}>查看 {x.code} 核查依据</button></section>)}
 </details>}
 <div className="card context"><p>{warning}</p>
 <details><summary>分级依据与材料范围 <ChevronDown/></summary><p>{guide}</p><p>{r.reference?"对照材料 · "+r.reference:"未提供对照材料，跨稿结论受限。"}</p>{r.notes.map((s,i)=><p key={i}>{s}</p>)}</details>
 <Mapping rows={rows}/></div>
 {!right.length&&risk&&<div className="card empty">此等级暂无记录。</div>}
 {votes.error&&flagged.length>0&&<p role="alert">暂时无法读取反馈。<button className="link" onClick={votes.retry}>重新加载</button></p>}
 {right.map(x=><FindingCard id={id} key={trial&&x.code==="E01"?scenario:x.code} row={x}>
  {votes.ready&&x.hits.length>0&&(!citationRisk(x.code)||job.data&&job.data.state!=="running")&&
   <RiskFeedback key={trial&&x.code==="E01"?scenario:citationRisk(x.code)?job.data?.stamp:0} trialCase={trial&&x.code==="E01"?scenario:undefined} store={votes.ready} code={x.code} label={x.label} stamp={citationRisk(x.code)?job.data?.stamp||0:0}/>}
 </FindingCard>)}
 {r.comparison&&!risk&&(!selected||r.comparison.rows.some(x=>x.codes.split(" ").includes(selected.code)))&&<details className="card extra"><summary>客户端结果对照与原稿复算 · {r.comparison.rows.length} 项 <ChevronDown/></summary><Comparison data={r.comparison}/></details>}
 {!selected&&!risk&&<details className="card extra"><summary>不适用 · {count("不适用")} 项，查看每项原因 <ChevronDown/></summary>{rows.filter(x=>x.status==="不适用").map(x=><p key={x.code}><b>{x.code}　{x.label}</b><br/>{x.note}</p>)}</details>}
 </div></div>
 <div className="printOnly"><p>{progress} · {r.reference||"未提供对照材料"}</p><p>{guide}{warning}</p>{r.notes.map((s,i)=><p key={i}>{s}</p>)}{flagged.map(x=><FindingCard print key={x.code} row={x}/>)}{r.comparison&&<><h2>附录 · 客户端结果对照与原稿复算</h2><Comparison data={r.comparison}/></>}{focus.length>0&&<p>建议重点复核（仅供复核）　{focus.map(x=>x.label).join("、")}</p>}{citationText(job.data).map((line,i)=><p key={i}>{line}</p>)}<h2>完整逐项清单</h2>{rows.map(x=><p key={x.code}>{mark(x.status)} {x.status}　{x.code}　{x.label}　{x.note} {x.method}</p>)}</div>
 </>
}
