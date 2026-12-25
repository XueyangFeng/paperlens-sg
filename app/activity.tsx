import {useState,useEffect} from "react";
import {Clock3,LoaderCircle,Square,CheckCircle2} from "lucide-react";
export type EventRow={time:number,text:string};
export type StartJob={ticket:string,title:string,logs:EventRow[],stage:string,percent?:number,waiting?:boolean,error?:string};
export function Log({logs,current,checked,stale}:{logs:EventRow[],current?:string,checked?:number,stale?:boolean}){
 return <div className="activityLog"><h3><Clock3/>检测日志</h3>
 {checked&&<p className={stale?"checkStale":"checkTime"}>上次向模型确认状态　{new Date(checked).toLocaleTimeString("zh-CN",{hour12:false})}</p>}
 <div role="log">{current&&<p><LoaderCircle className="spin"/>{current}</p>}
 {logs.slice().reverse().map(({time,text},i)=><p key={time+"-"+i}><time>{new Date(time).toLocaleTimeString("zh-CN",{hour12:false})}</time>{text}</p>)}</div></div>
}
export function Cancel({action}:{action:()=>Promise<void>}){
 const [busy,set]=useState(false),[error,err]=useState("");
 return <><button className="outline stopJob" disabled={busy} onClick={async()=>{
  set(true);err("");
  try{await action()}catch(e){err((e as Error).message)}finally{set(false)}
 }}><Square/>{busy?"正在取消…":"取消检测"}</button>{error&&<p className="alert">{error}</p>}</>
}
export async function stopJob(query:string){
 const r=await fetch("/api/activity?"+query,{method:"POST",headers:{"X-Paperlens":"1"}});
 const data=await r.json() as {error?:string,id?:string,state:string};
 if(!r.ok)throw Error(data.error||"取消请求失败，请重试");
 return data;
}
export function Starting({job,back,stop,finish}:{job:StartJob,back:()=>void,stop:()=>Promise<void>,finish:(id:string)=>void}){
 const [events,update]=useState<EventRow[]>([]),[problem,err]=useState("");
 const [ticks,tick]=useState(0);
 useEffect(()=>{
  if(job.error||!job.waiting)return;
  let live=true,timer:ReturnType<typeof setTimeout>;
  async function poll(){
   try{
    const res=await fetch("/api/activity?ticket="+job.ticket);
    const d=await res.json() as {id?:string,events:EventRow[],error?:string};
    if(!live)return;
    if(d.id){finish(d.id);return}
    if(d.events)update(d.events);
    if(d.error&&d.error!=="已请求取消"){err(d.error);return}
    tick(x=>x+1);
   }catch{}
   if(live)timer=setTimeout(poll,2000);
  }
  void poll();return()=>{live=false;clearTimeout(timer)}
 },[job.ticket,job.waiting,job.error]);
 const error=job.error||problem;
 return <><div className="intro"><div><h1>{job.title||"检测进度"}</h1><p>{error?"检测已停止":"正在准备检测报告"}</p></div>
 {error?<button className="outline" onClick={back}>返回检测入口</button>:<Cancel action={stop}/>}</div>
 <div className="card activity"><section><div className="between"><h2>检测进度</h2><strong>{error||events.at(-1)?.text||job.stage}</strong></div>
 {!error&&<progress aria-label="当前步骤进度" max={100} value={events.length?undefined:job.percent}/>}
 <p>{error?"可在检测历史中核对已保存的任务。":events.length?"材料已送达，正在建立报告。":ticks>4?"尚未确认收到文件。如上传时刷新了页面，请先查看检测历史。":"上传完成前请保持页面打开。"}</p>
 {job.logs.map((x,i)=><div className="stage" key={i}><CheckCircle2/>{x.text}</div>)}
 </section><Log logs={[...job.logs,...events]} current={error?undefined:events.length?"等待模型接收任务":job.stage}/></div></>
}
export function upload(data:FormData,ticket:string,signal:AbortSignal,progress:(n:number)=>void){
 return new Promise<any>((ok,fail)=>{
  const xhr=new XMLHttpRequest();
  xhr.open("POST","/api/papers?ticket="+ticket);
  xhr.setRequestHeader("X-Paperlens","1");
  xhr.responseType="json";
  xhr.upload.onprogress=e=>{if(e.lengthComputable)progress(Math.floor(e.loaded*100/e.total))};
  xhr.onload=()=>xhr.status===200?ok(xhr.response):fail(Error(xhr.response?.error||"提交未完成，请检查上传材料。"));
  xhr.onerror=()=>fail(Error("网络中断，请查看检测历史确认是否已提交。"));
  xhr.onabort=()=>fail(Error("已取消"));
  signal.addEventListener("abort",()=>xhr.abort(),{once:true});
  signal.throwIfAborted();xhr.send(data);
 });
}
