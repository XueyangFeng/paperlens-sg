"use client";
import {useState,useRef,useEffect} from "react";
import {FileText,FolderClosed,ClipboardList,CircleHelp,ChevronDown,ChevronRight,FileUp,TextAlignStart,Paperclip,ShieldCheck,ScanLine,ChartNoAxesCombined,Images,Quote,FlaskConical,SquareFunction,Scale,X,Download,Trash2,Search,BookOpen,CodeXml,LoaderCircle,LogOut,UserRound,Layers,Plus,History,Sparkles,LockKeyhole} from "lucide-react";
import {groups,checks,sections,type Report} from "./checks";
import {extract,plain} from "./read";
import {Catalog,Result,sample,date} from "./report";
import {Starting,upload,stopJob,Cancel,type StartJob} from "./activity";
import {Signature} from "./submission";
import {pledgeVersion} from "./integrity";
import {SourceScan,SubmissionForm,CodeDimensions,CodeCatalog,emptyDraft,type Draft} from "./lab";
import {codeTotal,type ProjectRow} from "./code-checks";
import {CostPanel,PaperPrice,type Costs} from "./costs";
type Row=ProjectRow&{nanoUsd?:number|null,id:string,title:string,created:number,count:number,mode:string,state:string,extension:string};
type View={id?:string,report:Report,state:string};
const api="/api/papers";
async function request(query="",method="GET",body?:FormData){
 const res=await fetch(api+query,{method,headers:{"X-Paperlens":"1"},body,cache:"no-store"});
 if(!res.headers.get("content-type")?.includes("application/json"))throw Error("服务暂时不可用，请刷新登录状态后重试。");
 const data=await res.json() as any;if(!res.ok)throw Error(data.error||"操作失败，请重试");return data;
}
const icons=[ChartNoAxesCombined,Images,Quote,FlaskConical,SquareFunction,Scale];
const tabs=[[0,"论文检测",ScanLine],[5,"代码检测",CodeXml],[1,"检测历史",FolderClosed],[2,"检测说明",ClipboardList]] as const;
const signatureTitle="学生科研诚信承诺书";
const message=(e:unknown)=>e instanceof Error?e.message:"解析失败，请检查文件格式";
export default function Workspace({name,auth,enabled,local=false,admin=false,mai=false}:{name:string,auth:string,enabled:boolean,local?:boolean,admin?:boolean,mai?:boolean}){
 const [page,setPage]=useState(()=>local&&typeof location!=="undefined"&&/^#report\/(?:sample|[a-f0-9-]{36})$/.test(location.hash)?3:0),[section,setSection]=useState(""),[menu,setMenu]=useState(false),[dialog,setDialog]=useState(""),[drag,setDrag]=useState(false);
 const ai=true,[paste,setPaste]=useState(false),[text,setText]=useState(""),[file,setFile]=useState<File>(),[reference,setReference]=useState<File>(),[title,setTitle]=useState("");
 const [busy,setBusy]=useState(""),[error,setError]=useState(""),[rows,setRows]=useState<Row[]>([]),[view,setView]=useState<View>(),[query,setQuery]=useState("");
 const joint=page===5&&section==="joint";
 const [draft,update]=useState<Draft>(emptyDraft);
 const [starting,setStart]=useState<StartJob>();
 const controller=useRef<AbortController|null>(null);
 const codeSection=section.startsWith("code:");
 const modal=useRef<HTMLDialogElement>(null);
 const [costs,setCosts]=useState<Costs>();
 const listVersion=useRef(0);
 async function list(){
  if(!name)return;
  const version=++listVersion.current;
  try{
   const data=await request(local?"?costs=1":"");
   if(version!==listVersion.current)return;
   setRows(local?data.papers:data);
   if(local)setCosts(data.costs);
  }catch(e){if(version===listVersion.current)setError(message(e))}
 }
 useEffect(()=>{void list()},[name]);
 useEffect(()=>{if(dialog)modal.current?.showModal();else modal.current?.close()},[dialog]);
 const nav=useRef(0),[reload,setReload]=useState(0),[loadError,setLoadError]=useState("");
 function go(n:number,scope="",id=""){
  nav.current++;
  setSection(scope);setMenu(false);setError("");setPage(n);setQuery("");window.scrollTo({top:0});
  if(local){
   const hash=n===5?(scope==="joint"?"#code/joint":"#code"):["","#papers","#checks","#report/"+(id||"sample")][n];
   if(location.hash!==hash)window.history.pushState(null,"",location.pathname+hash);
  }
 }
 useEffect(()=>{
  if(!local)return;
  async function restore(){
   const hash=location.hash,version=++nav.current;
   setDialog("");setMenu(false);setError("");setLoadError("");setSection("");setQuery("");
   const ticket=hash.match(/^#running\/([a-f0-9-]{36})$/)?.[1];
   if(ticket){setStart(old=>old?.ticket===ticket?old:{ticket,title:"",stage:"恢复检测记录",waiting:true,logs:[]});setPage(4);return}
   if(hash==="#report/sample"){setView({report:sample,state:"done"});setPage(3);return}
   const id=hash.match(/^#report\/([0-9a-f-]{36})$/)?.[1];
   if(hash==="#code"||hash==="#code/joint"){
    setPage(5);setSection(hash==="#code/joint"?"joint":"");setPaste(false);return;
   }
   if(!id){setPage(hash==="#papers"?1:hash==="#checks"?2:0);return}
   setPage(3);setView(undefined);
   try{const v=await request("?id="+id);if(version===nav.current)setView(v)}
   catch(e){if(version===nav.current)setLoadError(message(e))}
  }
  void restore();window.addEventListener("hashchange",restore);
  return ()=>{nav.current++;window.removeEventListener("hashchange",restore)};
 },[local,name,reload]);
 const active=page===3&&view?.state==="pending"?view.id:undefined;
 useEffect(()=>{
  if(!name)return;
  let alive=true,timer:ReturnType<typeof setTimeout>,polls=0;
  const tick=async()=>{
   try{
    if(active){
     const v=await request("?id="+active,++polls%3===0?"POST":"GET");
     if(!alive)return;
     setView(old=>old?.id===active&&old.state==="pending"?v:old);
     setError("");
     if(v.state!=="pending")void list();
    }else if(rows.some(r=>r.state==="pending")){
     await list();
    }
   }catch(e){if(alive)setError(message(e))}
   if(alive)timer=setTimeout(tick,active?3500:12000);
  };
  timer=setTimeout(tick,active?2500:12000);
  return ()=>{alive=false;clearTimeout(timer)};
 },[active,rows,name]);
 function pick(f?:File,extra=false){
  if(!f)return;
  setError("");
  if(f.size>15*1024*1024)return setError("《"+f.name+"》为 "+(f.size/1048576).toFixed(2)+" MB，请选择不超过 15 MB 的文件。");
  if(!(extra?/\.(pdf|docx|txt|md|csv)$/i:/\.(pdf|docx|txt|md)$/i).test(f.name)){
   return setError("无法使用《"+f.name+"》。请选择 PDF、DOCX、TXT、MD"+(extra?" 或 CSV":"")+" 文件。"+(/\.doc$/i.test(f.name)?"请先将旧版 Word 文档另存为 DOCX。":""));
  }
  if(extra)setReference(f);else{setFile(f);setTitle(f.name.replace(/\.[^.]+$/,"").slice(0,180))}
 }
 // Use a real file input at each interaction target. Validate after selection
 // so OS extension filters cannot hide supported documents.
 function picker(label:string,extra=false){
  return <input type="file" className="nativePick" aria-label={label} disabled={!!busy} onChange={e=>{
   const selected=e.currentTarget.files?.[0];
   e.currentTarget.value="";
   pick(selected,extra);
  }}/>;
 }
 function resume(ticket:string,id:string){
  if(location.hash!=="#running/"+ticket)return;
  window.history.replaceState(null,"","#report/"+id);setStart(undefined);setReload(n=>n+1);void list();
 }
 async function stopStart(){
  if(!starting)return;
  const t=starting.ticket;
  controller.current?.abort();
  setBusy("");
  setStart(old=>old&&{...old,error:"正在取消…"});
  try{
   const d=await stopJob("ticket="+t);
   if(d.id){resume(t,d.id);return}
   setStart(old=>old?.ticket===t?{...old,waiting:true,stage:"已请求取消，等待确认",error:d.state==="stopping"?undefined:"已取消"}:old);
  }catch(e){setStart(old=>old&&{...old,error:undefined,waiting:true});throw e}
 }
 async function cancelReport(id:string){
  const out=await stopJob("id="+id);
  if(out.state==="pending")setError("取消请求已记录，等待模型服务确认。");
  const result=await request("?id="+id);
  setView(v=>v?.id===id?result:v);
  await list();
 }
 const uploadPage=page===0||joint;
 const paperTitle=title.trim()||(paste?text.trim().split("\n")[0]?.slice(0,80):file?.name.slice(0,180))||"未命名论文";
 async function start(signer?:string){
  if(!paste&&!file)return setError("请先选择论文文件。");
  if(paste&&text.trim().length<15)return setError("请至少输入 15 个字符的正文。");
  if(!name){setDialog("登录与注册");return}
  if(joint){
   if(!draft.student.trim()||!draft.name.trim())return setError("请填写学生姓名和项目名称。");
   if(draft.project&&!draft.note.trim())return setError("请说明本版修改内容。");
   if(!draft.archive?.size||!draft.archive.name.toLowerCase().endsWith(".zip")||draft.archive.size>10485760)return setError("请选择 10 MB 以内的代码 ZIP。");
  }
  if(!enabled){setDialog("连接 OpenAI");return}
  if(!signer){setDialog(signatureTitle);return}
  setDialog("");setError("");setBusy("读取论文");
  const ctl=new AbortController(),signal=ctl.signal;
  controller.current=ctl;
  const ticket=local?crypto.randomUUID():"";
  const stamp=(text:string)=>({time:Date.now(),text});
  const change=(patch:Partial<StartJob>,log?:string)=>{
   signal.throwIfAborted();
   setStart(old=>old?.ticket===ticket?{...old,...patch,logs:log?[...old.logs,stamp(log)]:old.logs}:old);
  };
  const step=(stage:string)=>{
   signal.throwIfAborted();setBusy(stage);
   const m=stage.match(/(\d+) \/ (\d+)/);
   if(local)change({stage,percent:m?Math.floor(Number(m[1])*100/Number(m[2])):undefined});
  };
  if(local){
   setView(undefined);setPage(4);setStart({ticket,title:title||file?.name||"论文检测",logs:[stamp("已开始读取论文")],stage:"解析论文内容"});
   window.history.pushState(null,"","#running/"+ticket);window.scrollTo(0,0);
  }
  try{
   if(local)await new Promise(ok=>setTimeout(ok,25));
   signal.throwIfAborted();
   const main=paste?plain(text):await extract(file!,step);
   change({stage:reference?"解析对照材料":"准备上传",percent:undefined},"已解析原稿 · "+main.text.length.toLocaleString()+" 字符");
   const ref=reference?await extract(reference,step):undefined;
   change({stage:"上传材料",waiting:true,percent:0},ref?"对照材料已解析":undefined);
   const data=new FormData();
   data.set("file",paste?new File([text],"paper.txt",{type:"text/plain"}):file!);
   if(joint)data.set("archive",draft.archive!);
   data.set("data",JSON.stringify({pledge:{version:pledgeVersion,accepted:true,signer},lab:joint?{...draft,archive:undefined}:undefined,main,ref,ai,citations:local,title:paperTitle}));
   setBusy("正在检测");
   const result=local?await upload(data,ticket,signal,n=>{
    if(!signal.aborted)change({stage:n===100?"等待服务器确认":"上传材料 · "+n+"%",percent:n===100?undefined:n});
   }):await request("","POST",data);
   signal.throwIfAborted();
   if(local&&location.hash!=="#running/"+ticket){await list();return}
   if(local){window.history.replaceState(null,"","#report/"+result.id);setStart(undefined)}
   update(emptyDraft);setView(result);go(3,"",result.id);setFile(undefined);setText("");setTitle("");setReference(undefined);await list();
  }catch(e){
   if(!signal.aborted){if(local)change({error:message(e)});else setError(message(e))}
  }finally{if(controller.current===ctl){controller.current=null;setBusy("")}}
 }
 async function open(row:Row){
  const version=++nav.current;
  try{setBusy("读取报告");const r=await request("?id="+row.id,"GET");if(nav.current===version){setView(r);go(3,"",r.id);void list()}}
  catch(e){setError(message(e))}finally{setBusy("")}
 }
 async function retry(){
  if(!view?.id)return;
  try{
   setBusy("读取原稿");
   const row=rows.find(x=>x.id===view.id);
   const res=await fetch(api+"?id="+view.id+"&source=1",{cache:"no-store"});
   if(!res.ok||!row)throw Error("无法读取原稿，请重新选择文件。");
   const file=new File([await res.blob()],row.title+"."+row.extension);
   setReference(undefined);setPaste(false);pick(file);go(0);
  }catch(e){setError(message(e))}finally{setBusy("")}
 }
 async function remove(){
  const id=dialog;setDialog("");
  try{await request("?id="+id,"DELETE");setRows(rs=>rs.filter(r=>r.id!==id));setView(v=>v?.id===id?undefined:v);await list()}
  catch(e){setError(message(e))}
 }
 const notice=error&&<div className="alert" role="alert">{error}<button aria-label="关闭提示" onClick={()=>setError("")}><X/></button></div>;
 const filtered=rows.filter(r=>(r.title+" "+(r.projectName||"")).toLowerCase().includes(query.toLowerCase()));
 function history(recent=false){
  return <div className="card history">
   <div className="between">{recent?<><h2><History/>最近检测</h2><button className="link" onClick={()=>go(1)}>查看全部<ChevronRight/></button></>:<><h2>全部论文 <small>{rows.length}</small></h2><label className="search"><Search/><input placeholder="搜索项目或论文" value={query} onChange={e=>setQuery(e.target.value)}/></label></>}</div>
   {!filtered.length?<div className="empty"><FolderClosed/>{query?"没有匹配的论文":name?"暂无检测记录，完成检测后报告将保存在这里。":"登录后即可查看个人检测记录。"}</div>:
    filtered.slice(0,recent?3:undefined).map(row=><div className="paper" key={row.id}>
     <button className="paperTitle" onClick={()=>open(row)}><FileText/><span>{row.title}<small>{row.project&&<>{row.projectName} · V{row.version} · {row.decision} · </>}{date(row.created)} · {row.mode}</small>{local&&<small><PaperPrice nanoUsd={row.nanoUsd} pending={row.state==="pending"}/></small>}</span></button>
     <span className="count">{row.state==="pending"?"深度检测中":row.state==="cancelled"?"已取消":row.state==="failed"?"检测未完成":"已完成"}</span>
     {local&&row.state==="pending"&&<Cancel action={()=>cancelReport(row.id)}/>}
     <button className="link" onClick={()=>open(row)}>查看报告</button>
     <a className="icon" href={api+"?id="+row.id+"&source=1"} title="下载原稿" aria-label="下载原稿"><Download/></a>
     {row.project?<button className="link" title="提交新版" aria-label="提交新版" onClick={()=>{setPaste(false);setFile(undefined);setTitle("");setReference(undefined);update({...emptyDraft,project:row.project!,student:row.student!,name:row.projectName!});go(5,"joint")}}><Plus/>提交新版</button>:<button className="icon" onClick={()=>setDialog(row.id)} title="删除" aria-label="删除"><Trash2/></button>}
    </div>)}
  </div>
 }
 return <>
 <header><div className={page===3?"bar mainBar wideReport":"bar mainBar"}>
 <button className="logo" onClick={()=>go(0)}><img src="/favicon.svg" alt=""/>PaperLens</button>
 <nav aria-label="主导航">{tabs.filter(([i])=>local||i!==5).map(([i,label,Icon])=>{
  const active=page===i||(page===3&&i===(view&&!view.id?0:1));
  return <button key={i} aria-current={active?"page":undefined} className={active?"active":""} onClick={()=>{setDialog("");go(i)}}><Icon/>{label}</button>
 })}</nav>
 <div className="account"><button className="icon help" title="使用帮助" aria-label="使用帮助" onClick={()=>setDialog("使用帮助")}><CircleHelp/></button>
 {name?<><button className="profile" aria-expanded={menu} onClick={()=>setMenu(!menu)}><span className="avatar">{name.slice(0,1).toUpperCase()}</span><span className="username">{name.split("@")[0]}</span><ChevronDown/></button>
 {menu&&<div className="menu">
  <small>{name}</small>
  {admin&&<a href="#admin"><ShieldCheck/>课题组管理</a>}
  {local&&<a href="#password"><LockKeyhole/>修改密码</a>}
  <a target="_top" href={auth}><LogOut/>退出登录</a>
 </div>}</>:<a href={auth} target="_top" className="login"><UserRound/>登录 / 注册</a>}
 </div></div></header>
 <main className={page>=3?"wideReport":undefined} onClick={()=>setMenu(false)}>
 {!uploadPage&&notice}
 {page===5&&<>
  <div className="intro"><div><h1>代码检测</h1><p>{joint?"上传论文和源码，按项目归档每次送审材料与老师的意见。":"检查实验设置、数据使用和复现条件，定位需要复核的代码。"}</p></div></div>
  <div className="labModes"><button aria-pressed={!joint} onClick={()=>go(5)}><CodeXml/>源码扫描</button><button aria-pressed={joint} onClick={()=>{if(paste)setTitle(file?.name.replace(/\.[^.]+$/,"")||"");setPaste(false);go(5,"joint")}}><Layers/>与论文对照送审</button></div>
  {!joint&&<SourceScan name={name} auth={auth}/>}
 </>}
 {page===0&&<div className="intro"><div><h1>论文检测</h1><p>{local?"投稿前，请签署科研诚信承诺书，并确保检测报告中高、中、低风险均为零。":"核对论文中的数据、图表、文字和引用。"}</p></div><button className="outline" onClick={()=>{setView({report:sample,state:"done"});go(3)}}><BookOpen/>查看示例报告，试用反馈</button></div>}
 {uploadPage&&<>
 <div className="card upload entryUpload">
 {joint?<div className="labTitle"><h2><FileUp/>论文原稿</h2><small>每次送审均需上传当版原稿和代码</small></div>:<div className="switch">{[FileUp,TextAlignStart].map((Icon,i)=><button key={i} className={paste===!!i?"selected":""} onClick={()=>{if(paste!==!!i){setPaste(!!i);setTitle(i?"":file?.name.replace(/\.[^.]+$/,"")||"");setError("")}}}><Icon/>{i?"粘贴文本":"上传文件"}</button>)}</div>}
 {paste?<div className="paste"><input placeholder="论文标题（选填）" maxLength={180} value={title} onChange={e=>setTitle(e.target.value)}/><textarea placeholder="在此粘贴论文正文、图表说明及参考文献…" maxLength={350000} value={text} onChange={e=>setText(e.target.value)}/><small>{text.length.toLocaleString()} / 350,000</small></div>:
 <div className={"drop "+(drag?"drag":"")+(file?" paperChosen":" fileTarget")} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{
  e.preventDefault();setDrag(false);
  if(e.dataTransfer.files.length!==1)return setError("请一次选择一篇论文，对照文件可在下方另行添加。");
  pick(e.dataTransfer.files[0]);
 }}>
 {file?<><FileText className="big"/><strong aria-live="polite">{file.name}</strong><small>已选择 · {file.size>=1048576?(file.size/1048576).toFixed(2)+" MB":Math.ceil(file.size/1024)+" KB"}</small>
 <input className="editTitle" maxLength={180} aria-label="论文标题" value={title} onChange={e=>setTitle(e.target.value)}/>
 <div className="actions"><span className="fileTarget link">更换文件{picker("更换文件")}</span><button onClick={()=>{setFile(undefined);setTitle("");setError("")}}>移除</button></div></>:
 <><img className="art" src="/document.svg" alt=""/><strong>拖拽论文至此，或<span>点击上传</span></strong><p>支持 PDF、DOCX、TXT、MD 格式，单个文件不超过 15 MB</p>
 <span className="outline choose"><FileUp/>选择文件</span>{picker("选择论文文件")}</>}
 </div>}
 <div className="attachment"><span className="fileTarget"><Paperclip/>{reference?reference.name:"添加对照材料"}{picker(reference?"更换对照材料":"添加对照材料",true)}</span>{reference?<button className="icon" aria-label="移除对照材料" onClick={()=>{setReference(undefined);setError("")}}><X/></button>:<><small>选填</small><button className="icon" title="对照材料说明" onClick={()=>setDialog("对照材料")}><CircleHelp/></button></>}</div>
 {notice}
 {joint&&<SubmissionForm rows={rows} draft={draft} update={update}/>}
 <div className="entryAction">
  <p className="modelLine"><Sparkles/>AI 深度检测 · GPT-6.3 Astra · 最高推理强度{mai&&" · MAI LLM Proxy"}{!enabled&&"（待连接）"}</p>
  {!paste&&!file&&!busy?<span className="primary start fileTarget"><ScanLine/>{joint?"提交送审并检测":"开始检测"}{picker("选择论文以开始检测")}</span>:
 <button className="primary start" disabled={!!busy} onClick={()=>start()}>{busy?<><LoaderCircle className="spin"/>{busy}</>:<><ScanLine/>{joint?"提交送审并检测":"开始检测"}</>}</button>}
  <div className="private"><LockKeyhole/>{local?"提交材料仅本人及管理员可见":"论文与报告仅本人可见"}</div>
 </div>
 </div>
 </>}
 {page===0&&<>
 <div className="card coverage"><div className="between"><h2>{local?"论文检测维度":"检测维度"}</h2><button className="link" onClick={()=>go(2)}>全部 {checks.length} 项<ChevronRight/></button></div>
 <div className="dimensions">{icons.map((Icon,i)=><button key={i} onClick={()=>go(2,sections[i])}><span><Icon/></span><div>{sections[i]}<small>{groups.filter(g=>g.section===sections[i]).length} 个专题 · {groups.filter(g=>g.section===sections[i]).reduce((a,g)=>a+g.items.length,0)} 项</small></div></button>)}</div></div>
 </>}
 {page===5&&<CodeDimensions open={i=>go(2,"code:"+i)}/>}
 {(page===0||page===5)&&costs&&<CostPanel title="我的 API 费用" costs={costs}/>}
 {page===1&&<><div className="intro"><div><h1>检测历史</h1><p>管理个人论文、检测记录和报告</p></div><button className="primary" onClick={()=>go(0)}><Plus/>新建检测</button></div>{!name&&<p><a href={auth} className="link" target="_top">{local?"使用邮箱登录或注册":"使用 ChatGPT 登录或注册"}</a></p>}{costs&&<CostPanel title="我的 API 费用" costs={costs}/>}{history()}</>}
 {page===2&&<>{local&&<div className="labModes"><button aria-pressed={!codeSection} onClick={()=>go(2)}>论文 · {checks.length} 项</button><button aria-pressed={codeSection} onClick={()=>go(2,"code:0")}>代码 · {codeTotal} 项</button></div>}{codeSection?<CodeCatalog first={Number(section.slice(5))}/>:<Catalog initial={section}/>}</>}
 {page===4&&starting&&<Starting key={starting.ticket} job={starting} back={()=>go(0)} stop={stopStart} finish={id=>resume(starting.ticket,id)}/>}
 {page===3&&!view&&<div className="card result"><h2>检测报告</h2>{loadError?<><p role="alert">{loadError}</p><div className="actions"><button className="primary" onClick={()=>setReload(n=>n+1)}>重新加载报告</button><button className="link" onClick={()=>go(1)}>返回检测历史</button></div></>:<p aria-live="polite"><LoaderCircle className="spin"/> 正在读取检测进度…</p>}</div>}
 {page===3&&view&&<><button className="link back" onClick={()=>go(view.id?1:0)}>返回{view.id?"检测历史":"检测入口"}</button><Result feedback={local&&view.state==="done"} cancel={local&&view.id?()=>cancelReport(view.id!):undefined} retry={!view.report.lab&&view.id&&rows.some(x=>x.id===view.id)?retry:undefined} citations={local} key={view.id||"sample"} r={view.report} id={view.id} pending={view.state==="pending"}/></>}
 <footer><ShieldCheck/>检测结果仅作为复核线索，不直接认定学术不端。</footer>
 </main>
 <dialog className={dialog===signatureTitle?"pledgeDialog":undefined} ref={modal} onCancel={()=>setDialog("")} onClick={e=>{if(e.target===modal.current)setDialog("")}}>
 <div className="modal"><div className="between"><h2>{dialog.includes("-")?"删除论文":dialog}</h2><button aria-label="关闭" onClick={()=>setDialog("")}><X/></button></div>
 {dialog==="使用帮助"?<>{local&&<><h3>如何交给老师审核？</h3><p>在报告中点击“发送给老师”，将已签署的承诺书和通过检测的报告发送给老师。需要对照源码时，在“代码检测”中选择“与论文对照送审”。后续版本可在检测历史中提交。</p></>}<h3>怎样开始检测？</h3><p>{local?"使用邮箱登录或注册":"使用 ChatGPT 登录或注册"}，上传可选中文字的论文或粘贴正文。可添加一份对照材料，点击“开始检测”后签署承诺书。单份文档最多 35 万字符，PDF 最多 160 页。</p><h3>哪些内容会被保存？</h3><p>个人检测保留原稿和报告，直至你删除。投稿前送审会按项目归档原稿、代码和每次审核意见，不能自行删除。{local&&<>数据存储在{mai?"本机":"新加坡"}，管理员能查看账户信息、原稿和报告。一般账户每 24 小时可提交 3 次 AI 审阅。</>}对照文件仅用于本次处理，报告可能包含对照片段。深度检测会将论文、程序核算线索和对照材料文字交给{mai?" MAI LLM Proxy 转发至远程模型":" OpenAI "}处理。</p><h3>如何解读结果？</h3><p>检查清单含程序规则、AI 审阅和外部核验。报告记录实际执行范围。参考文献按题名和标识符联网核验，未接入全网查重库。误报、漏报均可能发生。</p></>:
 dialog==="登录与注册"?<><p>{local?"请用邮箱登录或创建账户。":"使用 ChatGPT 账户继续。首次登录会自动创建个人论文空间。"}请在登录后重新选择文件或粘贴文本。</p><a className="primary" href={auth} target="_top">登录 / 注册</a></>:
 dialog==="对照材料"?<p>可添加一份已获授权的旧稿、相关论文、基线表或 CSV 数据。支持 PDF、DOCX、TXT、MD 和 CSV。CSV 中每列为一条曲线，至少 12 个连续数值。核对表格、相似文本、图像和曲线时只使用本次提交的材料。</p>:
 dialog==="连接 OpenAI"?<p>站点尚未配置 OpenAI API 密钥。请站点所有者连接 OpenAI Developers，并配置 OPENAI_API_KEY。当前可用规则筛查，不会自动调用其他模型。</p>:
 dialog===signatureTitle?<Signature mai={mai} title={paperTitle} student={joint?draft.student:undefined} local={local} submit={signer=>void start(signer)}/>:
 <><p>将删除《{rows.find(r=>r.id===dialog)?.title}》的原稿和站内报告，此操作无法撤销。{local&&"已经产生的 API 费用会保留在统计中。"}</p><div className="actions"><button className="outline" onClick={()=>setDialog("")}>取消</button><button className="primary danger" onClick={remove}>确认删除</button></div></>}
 </div></dialog>
 </>
}
