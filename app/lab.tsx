import {useState,useEffect,useRef} from "react";
import {Upload,ShieldCheck,HardDrive,LoaderCircle,FileArchive,Archive,BookOpenCheck,CodeXml,Database,FileCode2,FlaskConical,GitCompare,Layers,ChartNoAxesCombined,Download,ChevronRight} from "lucide-react";
import {codeGroups,scanLabels,scanNotes,codeTotal,type Lab,type CrossCheck,type ProjectRow} from "./code-checks";

export type Draft={project:string,student:string,name:string,note:string,archive?:File};
export const emptyDraft:Draft={project:"",student:"",name:"",note:""};
export function SubmissionForm({draft,update,rows}:{draft:Draft,update:(d:Draft)=>void,rows:ProjectRow[]}){
 const projects=rows.filter((r,i)=>r.project&&rows.findIndex(x=>x.project===r.project)===i);
 const set=(d:Partial<Draft>)=>update({...draft,...d});
 return <div className="labForm">
 <div className="labFields">
 <label>研究项目<select value={draft.project} onChange={e=>{
  const r=projects.find(x=>x.project===e.target.value);
  set({project:r?.project||"",student:r?.student||draft.student,name:r?.projectName||"",note:""});
 }}><option value="">新建项目 · 首次送审</option>{projects.map(x=><option key={x.project} value={x.project}>{x.projectName} · 提交 V{(x.version||0)+1}</option>)}</select></label>
 <label>学生姓名<input disabled={!!draft.project} placeholder="填写真实姓名" maxLength={60} value={draft.student} onChange={e=>set({student:e.target.value})}/></label>
 </div>
 {!draft.project&&<label>项目名称<input placeholder="各版共用，例如「推荐算法研究」" maxLength={120} value={draft.name} onChange={e=>set({name:e.target.value})}/></label>}
 <label className="labZip"><Archive/>{draft.archive?.name||"上传代码 ZIP · 必填"}<input hidden type="file" accept=".zip" onChange={e=>{set({archive:e.target.files?.[0]});e.target.value=""}}/></label>
 <p>ZIP 最大 10 MB，最多 500 个文件。请包含源码、配置和运行说明，移除密钥、个人数据、依赖和模型权重。</p>
 <label>{draft.project?"本版修改说明 · 必填":"送审说明 · 选填"}<textarea placeholder="说明实验入口、主要改动或需要老师关注的问题" maxLength={1000} value={draft.note} onChange={e=>set({note:e.target.value})}/></label>
 </div>
}

const units=[{name:"源码扫描",items:scanLabels.map((label,i)=>({code:"S"+String(i+1).padStart(2,"0"),label}))},...codeGroups];
const sections=[["源码扫描",FileCode2,[0]],["数据与泄漏",Database,[1,2]],["模型与训练",Layers,[3]],["指标与基线",FlaskConical,[4,5]],["结果与统计",ChartNoAxesCombined,[6,7]],["运行与复现",GitCompare,[8]]] as const;
export function CodeDimensions({open}:{open:(n:number)=>void}){
 return <div className="card coverage"><div className="between"><h2>代码检测维度</h2><button className="link" onClick={()=>open(0)}>全部 {codeTotal} 项<ChevronRight/></button></div>
 <div className="dimensions">{sections.map(([name,Icon,ids])=><button key={name} onClick={()=>open(ids[0])}><span><Icon/></span><div>{name}<small>{ids.length} 个专题 · {ids.reduce<number>((n,i)=>n+units[i].items.length,0)} 项</small></div></button>)}</div></div>
}
export function CodeCatalog({first=0}:{first?:number}){
 return <><div className="intro"><div><h1>代码检测清单</h1><p>共 {codeTotal} 项，逐文件扫描 11 项，再对照论文审阅 80 项。仅在提交代码时启用。</p></div></div>
 <div className="card labPanel">{units.map((g,i)=><details key={i} open={i===first}><summary>{g.name} · {g.items.length} 项</summary>{g.items.map((x,j)=><p key={x.code}>{x.code}　{x.label}{!i&&<small>　{scanNotes[j]}</small>}</p>)}</details>)}</div></>
}

type Details={history:{id:number,decision:string,feedback:string,created:number}[],versions:{paper:string,title:string,created:number,version:number}[]};
const fmt=(t:number)=>new Date(t).toLocaleString("zh-CN",{hour12:false});
export function LabPanel({lab,id,review,pending,failed,blocked}:{blocked:boolean,lab:Lab,id:string,review?:CrossCheck[],pending:boolean,failed:boolean}){
 const admin=location.hash.startsWith("#admin/");
 const suffix="?id="+id+(admin?"&admin=1":""),url="/api/lab"+suffix;
 const [data,set]=useState<Details>(),[error,err]=useState(""),[feedback,write]=useState(""),[busy,wait]=useState(false);
 const [file,select]=useState<{index:number,line:number}>(),[source,show]=useState(""),[only,setOnly]=useState(false);
 const codePane=useRef<HTMLDetailsElement>(null);
 const pre=useRef<HTMLPreElement>(null);
 useEffect(()=>{if(pre.current){pre.current.scrollTop=0;pre.current.scrollLeft=0}},[source,file]);
 useEffect(()=>{let live=true;fetch(url).then(r=>r.json()).then((v:any)=>{if(live)v.error?err(v.error):set(v)}).catch(()=>{if(live)err("送审记录读取失败，请刷新。")});return()=>{live=false}},[url]);
 useEffect(()=>{
  if(!file)return;
  let live=true;show("正在读取…");
  if(codePane.current){codePane.current.open=true;codePane.current.scrollIntoView({block:"center"})}
  fetch(url+"&file="+file.index).then(r=>r.json()).then((res:any)=>{
   if(live)show(res.error||res.text||"空文件");
  }).catch(()=>{if(live)show("文件读取失败。")});
  return()=>{live=false};
 },[url,file]);
 const last=data?.history[0],versions=data?.versions||[];
 async function decide(decision:string){
  wait(true);err("");
  try{
   const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json","X-Paperlens":"1"},body:JSON.stringify({decision,feedback,last:last?.id||0})});
   const v=await r.json() as any;
   if(!r.ok)throw Error(v.error);
   set(v);write("");
  }catch(e){err((e as Error).message)}finally{wait(false)}
 }
 const loc=(index:number,line:number)=>index>=0&&<button className="link" onClick={()=>select({index,line})}>{lab.files[index].name} · 第 {line} 行</button>;
 const scanned=lab.files.filter(f=>f.code),sent=scanned.reduce((n,f)=>n+f.sent,0);
 const flags=lab.checks.filter(c=>c.count).length+(review||[]).filter(x=>x.status==="需复核").length;
 const page=file?Math.max(0,file.line-11):0;
 const preview=source.split("\n");
 return <section className="card labPanel">
 <div className="between"><h2><BookOpenCheck/>{lab.name} · V{lab.version}</h2><b className="labTag">{versions.length&&versions[0].paper!==id&&!last?"已有新版":last?.decision||"待老师审核"}</b></div>
 <p>{lab.student}　·　论文{lab.paperChange}　·　代码新增 {lab.files.filter(f=>f.change==="新增").length}、修改 {lab.files.filter(f=>f.change==="修改").length}、删除 {lab.removed.length} 个文件</p>
 {lab.note&&<p className="labNote">学生说明　{lab.note}</p>}
 <div className="actions"><a className="outline" href={"/api/papers"+suffix+"&source=1"}><Download/>论文原稿</a><a className="outline" href={url+"&zip=1"}><Archive/>代码 ZIP</a>
 {versions.map(v=><a key={v.paper} title={v.title+" "+fmt(v.created)} className={v.paper===id?"labTag":"link"} href={(admin?"#admin/":"#report/")+v.paper}>V{v.version}</a>)}</div>
 {last&&<p className="labNote">老师意见 · {fmt(last.created)}　{last.decision}　{last.feedback}</p>}
 {data&&data.history.length>1&&<details><summary>历次审核意见</summary>{data.history.map(h=><p key={h.id}>{fmt(h.created)}　{h.decision}　{h.feedback}</p>)}</details>}
 {admin&&data&&<details><summary>填写审核意见</summary><textarea value={feedback} onChange={e=>write(e.target.value)} maxLength={1000} placeholder="说明需要修改的代码、图表或实验…"/>
 <div className="actions">{["退回修改","同意投稿","待老师审核"].map(d=><button key={d} className={d==="同意投稿"?"primary":"outline"} disabled={busy||d==="同意投稿"&&(blocked||versions[0]?.paper!==id)} onClick={()=>decide(d)}>{d}</button>)}</div><p>仅可批准已签署承诺书且高、中、低风险均为零的最新版本。审核意见对提交者可见，后续版本需重新审核。</p></details>}
 {error&&<p className="alert">{error}</p>}
 <details><summary>查看本版与上一版的变化及文件指纹</summary>
 {lab.delta&&<><p>按提取的正文逐行对照，换行和排版也可能产生差异。每类最多展示 8 条。</p>{[lab.delta.added,lab.delta.removed].map((d,i)=><div key={i}><h3>{i?"减少":"新增"} {d.count} 行</h3>{d.examples.map((s,j)=><p key={j}>{s}</p>)}</div>)}</>}
 {lab.removed.map(n=><p key={n}>删除　{n}</p>)}{lab.files.filter(f=>f.change!=="未变").map(f=><p key={f.name}>{f.change}　{f.name}</p>)}
 <p>原稿 SHA-256　{lab.paperHash}</p><p>代码包 SHA-256　{lab.zipHash}</p></details>
 <details ref={codePane}><summary>在线查看代码 · {lab.files.length} 个文件</summary>
 <select aria-label="源文件" value={file?.index??""} onChange={e=>select({index:Number(e.target.value),line:1})}><option disabled value="">选择文件</option>{lab.files.map((f,i)=><option key={i} value={i} disabled={!f.lines}>{f.change} · {f.name} {f.lines?" · 模型可见 "+f.sent+" / "+f.lines+" 行":" · 请下载查看"}</option>)}</select>
 {file&&<><p>Notebook 按代码单元合并后编号。普通源文件按原行号显示。</p><pre ref={pre}>{preview.slice(page,page+100).map((s,i)=><span className={file.line===page+i+1?"highlight":""} key={i}>{page+i+1}　{s}{"\n"}</span>)}</pre>
 <div className="actions">{page>0&&<button className="link" onClick={()=>select({...file,line:Math.max(1,page-89)})}>上一页</button>}{page+100<preview.length&&<button className="link" onClick={()=>select({...file,line:page+111})}>下一页</button>}</div></>}
 </details>
 <div className="between labReview"><h2><CodeXml/>代码检测 · {lab.checks.length+(review?.length||0)} / {codeTotal} 项</h2><button className="link" onClick={()=>setOnly(!only)}>{only?"查看全部":"只看需复核"} · {flags} 项需复核</button></div>
 {review&&<p>论文与代码对照　{["需复核","未见异常","材料不足","不适用"].map(s=>s+" "+review.filter(x=>x.status===s).length+" 项").join("　")}</p>}
 <p>扫描了 {scanned.length} 个源文件，共 {lab.lines} 行。模型可见 {sent} 行源码。{sent<lab.lines&&"受长度限制，仅部分源码参与论文对照。"}{pending?"正在对照论文逐项审阅。":failed&&!review?"模型核对未完成。":""}未运行代码，提示只用于复核。下方论文统计单独计算。</p>
 {units.map((g,i)=>{
  const list=g.items.map((x,j)=>({x,c:i?undefined:lab.checks[j],v:i?review?.find(y=>y.code===x.code):undefined}));
  const n=list.filter(({c,v})=>c?.count||v?.status==="需复核").length;
  if(only&&!n)return null;
  return <details key={i+":"+only} open={only}><summary>{g.name} · {list.length} 项　{n>0&&<strong>{n} 项需复核</strong>}</summary>
  {list.map(({x,c,v})=>{
   const alert=c?.count||v?.status==="需复核";
   if(only&&!alert)return null;
   return <div className="labItem" key={x.code}><b className={alert?"attention":""}>{x.code}　{x.label} · {c?(c.na?"不适用":c.count?"需复核":"✓ 未触发"):v?.status||(pending?"审阅中":"未取得结果")}</b>
   {c&&!c.count&&<p>{c.na?"未识别到相应的随机操作。":scanNotes[Number(x.code.slice(1))-1]+" 本次未触发这项提示。"}</p>}{c&&c.count>0&&<><p>{c.why}{c.count>8?" 共 "+c.count+" 处，展示前 8 处。":""}</p>{c.hits.map((h,k)=><div key={k}>{loc(h.file,h.line)}<pre>{h.snippet}</pre></div>)}</>}
   {v&&<><p>{v.basis}</p>{loc(v.file,v.line)}</>}</div>
  })}</details>
 })}</section>
}

type Scan={files:string[],lines:number,checks:{label:string,count:number,na?:boolean,why:string,hits:{file:number,line:number,snippet:string}[]}[]};
export function SourceScan({name,auth}:{name:string,auth:string}){
 const [zip,choose]=useState<File>(),[result,set]=useState<Scan>(),[error,fail]=useState(""),[busy,wait]=useState(false);
 const [dragging,drag]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 function pick(file?:File){
  if(!file||busy)return;
  if(!file.name.toLowerCase().endsWith(".zip")||!file.size||file.size>10485760)return fail("请选择不超过 10 MB 的源码 ZIP。");
  set(undefined);fail("");choose(file);
 }
 async function run(){
  if(!name){location.href=auth;return}
  if(!zip||busy)return;
  wait(true);fail("");set(undefined);
  try{
   const res=await fetch("/api/code",{method:"POST",headers:{"X-Paperlens":"1"},body:zip});
   const data=await res.json() as Scan&{error?:string};
   if(!res.ok)throw Error(data.error||"无法扫描此文件。");
   set(data);
  }catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 return <section className="card codeScan">
  <input type="file" ref={input} hidden accept=".zip" onChange={e=>{pick(e.target.files?.[0]);e.target.value=""}}/>
  <div className={"sourceZone"+(dragging?" dragging":"")+(zip?" hasZip":"")}
   onDragOver={e=>{e.preventDefault();if(!busy)drag(true)}}
   onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))drag(false)}}
   onDrop={e=>{
    e.preventDefault();drag(false);
    if(busy)return;
    if(e.dataTransfer.files.length!==1)return fail("请每次选择一个 ZIP 压缩包。");
    pick(e.dataTransfer.files[0]);
   }}>
   {!zip?<button className="sourcePick" onClick={()=>input.current?.click()} aria-label="选择 ZIP 文件">
    <span className="sourceArt" aria-hidden="true"><span className="folderBack"/><span className="folderSheet"/><span className="folderFace"><CodeXml/></span></span>
    <strong>{dragging?"松开即可选择文件":"将源码 ZIP 拖到这里"}</strong>
    <span className="sourceLimit">最大 10 MB · 最多 500 个文件</span>
    <span className="primary"><Upload/>选择 ZIP 文件</span>
   </button>:<div className="sourceReady">
    <span className="sourceFile"><FileArchive/></span>
    <div className="sourceName"><strong>{zip.name}</strong>
     <span>{zip.size>=1048576?(zip.size/1048576).toFixed(2)+" MB":Math.ceil(zip.size/1024)+" KB"} · {dragging?"松开即可替换":busy?"正在扫描":result?"扫描完成":"已选择，等待检测"}</span></div>
    <div className="actions">
     <button className="outline" disabled={busy} onClick={()=>input.current?.click()}>更换文件</button>
     <button className="primary" disabled={busy} onClick={run}>{busy?<LoaderCircle className="spin"/>:<CodeXml/>}{busy?"正在扫描…":!name?"登录后检测":result?"重新检测":"开始代码检测"}</button>
    </div>
   </div>}
   {!result&&<p className="sourceHint">请移除密钥、个人数据和模型权重后再上传。</p>}
  </div>
  <div className="scanPrivacy">
   <span><ShieldCheck/>仅静态扫描，不运行代码</span>
   <span><CodeXml/>不调用 AI 模型</span>
   <span><HardDrive/>不保存代码包和扫描记录</span>
  </div>
  {error&&<p role="alert" className="alert">{error}</p>}
  {result&&<div className="labPanel"><h2>扫描结果 · {result.checks.filter(x=>x.count).length} 项需复核</h2><p>共 {result.files.length} 个文件，扫描 {result.lines} 行源码。未触发提示的项目仍需结合实验复核。</p>
   {result.checks.map((x,i)=><details key={i} open={!!x.count}><summary>{x.label} · {x.na?"不适用":x.count?x.count+" 处需复核":"未触发"}</summary><p>{x.count?x.why:scanNotes[i]}</p>
    {x.hits.map((h,j)=><div key={j}>{result.files[h.file]} · 第 {h.line} 行<pre>{h.snippet}</pre></div>)}</details>)}
  </div>}
 </section>
}
