import {highGuide,highKinds,rank} from "./high-risk";
import {audit,levels,focusItems,eth,sources} from "./audit";
import {codeItems,codeTotal,scanNotes} from "./code-checks";
import {citationText,type Citations} from "./citation-report";
import type {Report} from "./checks";
import type {PDFReport} from "./pdf-render";
type Row=ReturnType<typeof audit>[number];
export const warning="分级取决于证据是否充分，以及问题对论文结论的影响。高风险也不等于已经认定学术不端。";
export const labels=[...levels,"没问题","不适用"];
export const meaning=["证据较明确，可能影响主要结论","有具体疑点，还需要核实","大概率不影响结论，可能是小差错","已核对，没发现异常","与本文无关，或现有材料无法判断"];
export const guide=labels.map((s,i)=>s+" · "+meaning[i]).join("。")+"。每项只按最高等级计一次。"+highGuide;
export const riskName=(x:Row)=>x.highKind?x.status+" · "+x.highKind:x.status;
export const proofHeadings=["问题","证据","影响","复核"];
export function describeFinding(row:Row,f:Row["hits"][number]){
 const level=levels[rank(f)];
 const summary=f.summary||row.brief||f.reason||row.label;
 const figures=f.figures?.filter(x=>x.label&&x.value)||[];
 const steps=f.advice.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const impact=f.impact||f.coreLink||(level==="低风险"?"暂未发现对结论的直接影响。":
  level==="高风险"?"可能改变主要结论，需优先核对。":"是否影响结论仍需核实。");
 // Keep supporting evidence available in the audit trail, including for older reports.
 const seen=new Set([summary,f.evidence,impact]);
 const details=[
  ["判断依据",f.reason],["独立佐证",f.corroboration],["其他解释",f.alternative],["核心结论",f.coreLink]
 ].flatMap(([label,raw])=>{
  const text=raw?.trim();
  if(!text||seen.has(text))return [];
  seen.add(text);
  return [{label,text}];
 });
 return {summary,figures,details,impact,steps,level};
}
export const verdict=(n:number,pending:boolean,incomplete:boolean)=>(pending?"目前":incomplete?"已核部分":"本次检查")+(n?"发现 "+n+" 项需要复核的问题。":"暂未发现需要列入风险的问题。");
export const plainStatus=(s:string)=>s==="待核验"?"现有材料无法判断":s;
export function reportData(r:Report,rows:Row[],pending:boolean,progress:string,c?:Citations):PDFReport{
 const flagged=rows.filter(x=>x.hits.length).sort((a,b)=>levels.indexOf(a.status)-levels.indexOf(b.status));
 const blocks:PDFReport["blocks"]=[];
 const section=(text:string)=>blocks.push({kind:"section",text});
 const note=(text:string)=>blocks.push({kind:"note",text});
 const title=(text:string,tone=3)=>blocks.push({kind:"title",text,tone});
 const paragraph=(text:string)=>blocks.push({text});
 const counts=labels.map(name=>({name,n:rows.filter(x=>x.status===name).length}));
 if(counts[0].n)paragraph("高风险分类　"+highKinds.map(k=>k+" "+rows.filter(x=>x.highKind===k).length+" 项").join("　/　"));
 note(guide);
 const na=counts[4].n,limited=rows.filter(x=>x.status==="不适用"&&!x.note.startsWith("本文不涉及")).length;
 note("不适用 "+na+" 项中，"+(na-limited)+" 项本文不涉及，"+limited+" 项现有材料无法判断。");
 if(c?.rows.length)paragraph("虚假引用专项核验 · 已处理 "+c.rows.filter(x=>x.status).length+" / "+c.rows.length+" 条，其中 "+c.rows.filter(x=>x.status==="unknown").length+" 条无法确认。");
 if(r.lab){
  const l=r.lab;
  section("投稿前送审 · "+l.name+" · V"+l.version);
  paragraph(l.student+"　"+l.paperChange+"　"+l.note);
  note("原稿 SHA-256 "+l.paperHash+"　代码包 SHA-256 "+l.zipHash);
  title("代码检测 "+(l.checks.length+(r.codeReview?.length||0))+" / "+codeTotal+" 项");
  note("静态扫描 "+l.lines+" 行代码，模型可见 "+l.files.reduce((n,f)=>n+(f.code?f.sent:0),0)+" 行代码。未实际运行，结果仅供复核。");
  for(const [i,x] of l.checks.entries()){
   paragraph(x.label+" · "+(x.na?"不适用":x.count?"需复核　"+x.why:"未触发　"+scanNotes[i]));
   for(const h of x.hits)note(l.files[h.file].name+" 第 "+h.line+" 行　"+h.snippet);
  }
  for(const x of r.codeReview||[]){
   title(x.code+"  "+codeItems.find(y=>y.code===x.code)?.label+" · "+x.status);
   paragraph(x.basis);
   if(x.file>=0)note(l.files[x.file].name+" 第 "+x.line+" 行");
  }
 }
 if(flagged.length){
  section("风险与判断依据");
  for(const x of flagged){
   title(riskName(x)+"   "+x.code+"   "+x.label,labels.indexOf(x.status));
   for(const [i,f] of x.hits.entries()){
    const d=describeFinding(x,f);
    if(x.hits.length>1)title(["证据 "+(i+1)+" / "+x.hits.length,d.level,f.highKind].filter(Boolean).join(" · "),4);
    paragraph(proofHeadings[0]+"　"+d.summary);
    paragraph(proofHeadings[1]+"　"+f.where);
    if(d.figures.length)note(d.figures.map(v=>v.label+" "+v.value).join("　"));
    paragraph(f.evidence);
    paragraph(proofHeadings[2]+"　"+d.impact);
    paragraph(proofHeadings[3]+"　"+d.steps.map((step,n)=>(n+1)+". "+step).join("\n"));
   }
  }
 }
 const focus=focusItems(r,rows);
 if(focus.length){section("建议重点复核");for(const x of focus){title(x.code+" "+x.label);paragraph(x.why);paragraph(x.next)}}
 if(r.comparison){
  section("原稿专项复算");
  paragraph(r.comparison.summary);note(r.comparison.scope);
  for(const x of r.comparison.rows){
   title(x.label+" · "+plainStatus(x.status)+" · "+x.codes);
   note("客户端结果　"+x.prior);paragraph(x.verified);paragraph(x.action);
  }
  for(const chart of r.comparison.charts||[])blocks.push({text:chart.label,chart:chart.src});
 }
 const citations=citationText(c);
 if(citations.length){
  section("虚假引用专项核验");
  for(const line of citations){
   if(line.startsWith("["))blocks.push({text:line,kind:"rule"});else note(line);
  }
 }
 section("逐项检查清单");
 for(const x of rows){
  blocks.push({kind:"rule",text:[x.code,riskName(x),x.group,x.label].join("   ")});
  note(x.note||x.method||x.status);
  for(const [i,f] of x.hits.entries()){
   const {details}=describeFinding(x,f);
   note((x.hits.length>1?"证据 "+(i+1)+" · ":"")+(f.category||"程序识别的异常"));
   for(const {label,text} of details)note(label+"　"+text);
  }
  for(const f of x.cleared)note(["已排除的候选",f.where,f.evidence,f.reason].filter(Boolean).join("　"));
 }
 section("核验范围与方法");
 note(r.reference?"对照材料　"+r.reference:"未提供对照材料");
 for(const s of r.notes)note(s);
 for(const [name,ids,method] of eth){title(name);note(ids+"   "+method)}
 for(const pair of sources)note(pair.join("  "));
 const meta=[pending?"进行中快照":r.mode,r.created?new Date(r.created).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false})+" 北京时间":"",progress].filter(Boolean).join("    /    ");
 return {report:r,summary:(r.mode.includes("已取消")?"检测已取消，以下仅是部分结果。":verdict(flagged.length,pending,!!r.missing?.length))+" "+warning,meta,counts,blocks};
}
