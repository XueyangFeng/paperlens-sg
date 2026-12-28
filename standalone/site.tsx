import {createRoot} from "react-dom/client";
import {useState,useEffect} from "react";
import {ShieldCheck,Search,Download,UserRound,Mail,LockKeyhole,Eye,EyeOff} from "lucide-react";
import {CostPanel,PaperPrice,accountTotals,type Costs} from "../app/costs";
import Workspace from "../app/workspace";
import {Result,date} from "../app/report";
import type {Report} from "../app/checks";
import "../app/globals.css";
import "./style.css";
type User={id:string,email:string,created:number,role:string,last_login:number};
import type {ProjectRow} from "../app/code-checks";
type Paper=ProjectRow&{nanoUsd:number|null,id:string,owner:string,created:number,title:string,mode:string,state:string,count:number,extension:string};
async function call(path:string,body?:Record<string,unknown>){
 const r=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{"X-Paperlens":"1","Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
 let data:any;
 try{data=await r.json()}catch{throw Error("网络连接失败，请刷新重试。")}
 if(!r.ok)throw Error(data.error||"服务暂不可用。");
 return data;
}
function Header({user}:{user?:User}){
 return <header><div className={"bar authBar"+(location.hash.startsWith("#admin/")?" wideReport":"")}><a className="logo" href="/"><img src="/favicon.svg" alt=""/>PaperLens</a><div className="account">{user&&<a href="#password" className="accountEmail">{user.email}</a>}<a href="/" className="link">{user?"回到工作台":"查看检测功能"}</a>{user&&<a href="#logout">退出</a>}</div></div></header>
}
function Auth({user,page,mai}:{user?:User,page:string,mai?:boolean}){
 const register=page==="register",change=page==="password",title=change?"修改密码":register?"注册账户":"登录论文镜";
 const [msg,setMsg]=useState(""),[busy,setBusy]=useState(false),[show,setShow]=useState(false);
 return <><Header user={user}/><main className="authMain"><form className="card loginForm" onSubmit={async e=>{
  e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));
  if((register||change)&&(change?data.next:data.password)!==data.confirm)return setMsg("两次输入的密码不一致。");
  setBusy(true);setMsg("");
  try{await call(page,{email:data.email,password:data.password,next:data.next,accepted:data.accept==="on"});if(page==="login"&&(location.hash==="#admin"||/^#(?:report|admin|running)\/[a-f0-9-]{36}$/.test(location.hash)))location.reload();else location.replace("/")}
  catch(err){setMsg((err as Error).message);setBusy(false)}
 }}>
 <img src="/document.svg" width="128" height="92" alt=""/>
 <h1>{title}</h1>
 <p>{change?"修改后其他设备会退出登录。":register?"创建个人论文与报告空间。":"登录后可提交论文，查看和下载报告。"}</p>
 {!change&&<label>邮箱<div><Mail/><input name="email" autoComplete="username" type="email" placeholder="请输入邮箱" required maxLength={180}/></div></label>}
 <label>{change?"当前密码":"密码"}<div><LockKeyhole/><input name="password" type={show?"text":"password"} autoComplete={register?"new-password":"current-password"} placeholder={register?"至少 10 位，含字母和数字":"请输入密码"} required maxLength={128}/><button type="button" aria-label="切换密码显示" onClick={()=>setShow(!show)}>{show?<EyeOff/>:<Eye/>}</button></div></label>
 {change&&<label>新密码<div><LockKeyhole/><input type="password" name="next" placeholder="至少 10 位，含字母和数字" autoComplete="new-password" required maxLength={128}/></div></label>}
 {(register||change)&&<label>确认密码<div><LockKeyhole/><input type="password" name="confirm" placeholder="再次输入新密码" autoComplete="new-password" required maxLength={128}/></div></label>}
 {register&&<label className="disclosure"><input name="accept" type="checkbox" required/>我了解资料存储在{mai?"本机":"新加坡"}，管理员可查看邮箱、登录时间、原稿、代码和报告。送审版本会归档，AI 审阅会{mai?"通过本机 MAI LLM Proxy 向远程模型":"向 OpenAI"}发送论文和代码片段。</label>}
 {msg&&<div className="alert" role="alert">{msg}</div>}
 <button disabled={busy} className="primary start">{busy?"正在提交…":change?"保存新密码":register?"创建账户":"登录"}</button>
 {!change&&<p>{register?"已有账户？":"第一次使用？"} <a className="link" href={register?"#login":"#register"}>{register?"返回登录":"注册账户"}</a></p>}
 {!change&&<a className="link" href="#report/sample">免登录试用风险分级与反馈</a>}
 </form></main></>
}
function Admin({user}:{user:User}){
 const [costs,setCosts]=useState<Costs>();
 const cumulative=accountTotals(costs);
 const [users,setUsers]=useState<User[]>([]),[papers,setPapers]=useState<Paper[]>([]),[owner,setOwner]=useState(""),[q,setQ]=useState(""),[error,setError]=useState(""),[view,setView]=useState<{report:Report,state:string,id:string}>();
 async function refresh(){try{const d=await call("admin");setPapers(d.papers);setUsers(d.users);setCosts(d.costs);setError("")}catch(e){setError((e as Error).message)}}
 const routeId=location.hash.match(/^#admin\/([a-f0-9-]{36})$/)?.[1];
 const [retry,setRetry]=useState(0);
 useEffect(()=>{if(!routeId)void refresh()},[routeId]);
 useEffect(()=>{
  const id=routeId;setError("");
  if(!id){setView(undefined);return}
  let stopped=false,timer:ReturnType<typeof setTimeout>;
  const load=async()=>{try{
   const v=await call("papers?admin=1&id="+id);
   if(!stopped){setView(v);if(v.state==="pending")timer=setTimeout(load,8000)}
  }catch(e){if(!stopped)setError((e as Error).message)}};
  void load();return ()=>{stopped=true;clearTimeout(timer)};
 },[routeId,retry]);
 const [scope,filter]=useState("全部");
 const selected=users.find(u=>u.id===owner);
 const filtered=users.filter(u=>u.email.includes(q.trim().toLowerCase())||papers.some(p=>p.owner===u.id&&(p.title+" "+(p.student||"")+" "+(p.projectName||"")).toLowerCase().includes(q.trim().toLowerCase())));
 const latest=new Map<string,number>();
 for(const p of papers)if(p.project)latest.set(p.project,Math.max(latest.get(p.project)||0,p.version||0));
 const label=(p:Paper)=>p.project&&p.version!==latest.get(p.project)&&p.decision==="待老师审核"?"已有新版":p.decision;
 const matches=(p:Paper)=>[p.title,p.student,p.projectName,users.find(u=>u.id===p.owner)?.email].join(" ").toLowerCase().includes(q.trim().toLowerCase());
 const docs=papers.filter(matches).filter(p=>owner?p.owner===owner:filtered.some(u=>u.id===p.owner)).filter(p=>scope==="全部"||(scope==="单独检测"?!p.project:scope==="全部送审"?!!p.project:label(p)===scope)).sort((a,b)=>(a.projectName||"￿").localeCompare(b.projectName||"￿")||a.owner.localeCompare(b.owner)||(b.version||0)-(a.version||0)||b.created-a.created);
 return <><Header user={user}/><main className={routeId?"wideReport":undefined}>
 {error&&<p className="alert">{error}</p>}
 {routeId&&view?.id!==routeId?<div className="card result"><h2>检测报告</h2>{error?<><button className="primary" onClick={()=>setRetry(n=>n+1)}>重新加载报告</button> <a href="#admin" className="link">返回管理后台</a></>:<p>正在读取检测进度…</p>}</div>:routeId&&view?<><button className="link back" onClick={()=>location.hash="admin"}>返回管理后台</button><Result citations key={view.id} r={view.report} id={view.id} pending={view.state==="pending"}/></>:<>
 <div className="intro"><div><h1>课题组管理后台</h1><p>按学生查看项目、论文原稿、代码与历次送审记录。管理员的查阅操作会留下记录。</p></div><button className="outline" onClick={refresh}>刷新列表</button></div>
 <div className="card result"><div className="summary">{[["注册账户",users.length],["送审项目",new Set(papers.map(p=>p.project).filter(Boolean)).size],["AI 审阅中",papers.filter(p=>p.state==="pending").length],["待老师审核",papers.filter(p=>label(p)==="待老师审核").length]].map(([k,n])=><div key={k}><strong>{n}</strong>{k}</div>)}</div></div>
 {costs&&<CostPanel costs={costs} owner={selected?.id} title={selected?"API 费用 · "+(papers.find(p=>p.owner===selected.id&&p.student)?.student||selected.email):"课题组 API 费用"}/>}
 <div className="adminGrid"><section className="card library"><h2><UserRound/>账户列表</h2><label className="search"><Search/><input type="search" placeholder="搜索姓名、邮箱、项目或论文" value={q} onChange={e=>{setQ(e.target.value);setOwner("")}}/></label>
 <button className={"person "+(!owner?"on":"")} onClick={()=>setOwner("")}>全部账户</button>
 {filtered.map(u=><button className={"person "+(owner===u.id?"on":"")} key={u.id} onClick={()=>setOwner(u.id)}><b>{papers.find(p=>p.owner===u.id&&p.student)?.student} {u.email}</b><small>{u.role==="admin"?"管理员":"普通用户"} · {papers.filter(p=>p.owner===u.id).length} 条记录</small>{costs&&<small className="paperPrice">累计 API 费用 <b>{cumulative(u.id)}</b></small>}<small>注册于 {date(u.created)}</small><small>最近登录 {u.last_login?date(u.last_login):"暂无"}</small></button>)}</section>
 <section className="card library"><h2><ShieldCheck/>{selected?.email||"全部论文"}</h2><div className="labFilters">{["全部","全部送审","待老师审核","退回修改","同意投稿","单独检测"].map(s=><button key={s} className={s===scope?"labTag":"link"} onClick={()=>filter(s)}>{s}</button>)}</div><p>共 {docs.length} 条记录</p>
 {!docs.length&&<p className="empty">暂无检测记录</p>}
 {docs.map(p=><div className="adminDoc" key={p.id}>{p.project&&<p><b className="labTag">{label(p)}</b>　{p.student} · {p.projectName} · V{p.version}</p>}<h3>{p.title}</h3>{p.note&&<p>{p.note}</p>}<p>{users.find(u=>u.id===p.owner)?.email} · {date(p.created)}</p><p>{p.mode} · {p.state==='pending'?'审阅中':p.state==='cancelled'?'已取消':p.state==='failed'?'AI 未完成':'已完成'}</p><p><PaperPrice nanoUsd={p.nanoUsd} pending={p.state==="pending"}/></p>
 <div className="actions"><button className="primary" onClick={()=>location.hash="admin/"+p.id}>{p.project?"查看代码与审核":"查看报告"}</button>{p.project&&<a className="outline" href={"/api/lab?admin=1&zip=1&id="+p.id}><Download/>下载代码</a>}<a className="outline" href={"/api/papers?admin=1&source=1&id="+p.id}><Download/>下载原稿</a></div></div>)}</section></div></>}
 </main></>
}
function Site(){
 const [page,setPage]=useState(location.hash.slice(1)),[data,setData]=useState<{user?:User,enabled:boolean,mai?:boolean}>(),[err,setErr]=useState("");
 useEffect(()=>{const h=()=>{setPage(location.hash.slice(1));window.scrollTo(0,0)};
 const update=()=>call("session").then(setData).catch(()=>setErr("连接服务失败，请刷新重试。"));
 void update();window.addEventListener("hashchange",h);window.addEventListener("pageshow",update);
 return()=>{window.removeEventListener("hashchange",h);window.removeEventListener("pageshow",update)}},[]);
 useEffect(()=>{if(page==="logout")call("logout",{}).then(()=>location.replace("/")).catch(()=>setErr("未能退出，请刷新重试。"))},[page]);
 if(err||!data||page==="logout")return <main>{err||"正在加载账户…"}</main>;
 const u=data.user;
 if(!u&&(["login","register","admin","password"].includes(page)||/^(admin|report|running)\/[a-f0-9-]{36}$/.test(page)))return <Auth mai={data.mai} key={page} page={page==="register"?"register":"login"}/>;
 if(u&&page==="password")return <Auth user={u} page="password"/>;
 if(u?.role==="admin"&&(page==="admin"||page.startsWith("admin/")))return <Admin user={u}/>;
 return <Workspace mai={data.mai} key={u?.email||'guest'} local admin={u?.role==='admin'} name={u?.email||""} auth={u?"#logout":"#login"} enabled={data.enabled}/>;
}
createRoot(document.getElementById('root')!).render(<Site/>);
