import {useEffect,useRef,useState} from "react";
import {Check,ThumbsDown,ThumbsUp,X} from "lucide-react";
import {feedbackLimit,topicOf,type Feedback,type Verdict} from "./feedback";

type Answers=Record<string,Feedback|undefined>;
async function request(url:string,method="GET",data?:object){
 const res=await fetch(url,{method,cache:"no-store",headers:{"X-Paperlens":"1","Content-Type":"application/json"},body:JSON.stringify(data)});
 const value=await res.json();
 if(!res.ok)throw Error(value.error||"操作失败，请稍后重试。");
 return value;
}

const trialKey="paperlens:sample:feedback:v1";
function readTrial():Answers{
 try{
  const data:Answers=JSON.parse(sessionStorage.getItem(trialKey)||"{}");
  return Object.fromEntries(Object.entries(data).filter(([,v])=>
   (v?.verdict==="correct"||v?.verdict==="false_positive")&&typeof v.reason==="string"&&v.stamp===0));
 }catch{return {}}
}
export function useFeedback(id?:string,trial=false){
 const [answers,set]=useState<Answers|undefined>(()=>trial?readTrial():undefined),[error,fail]=useState(false),[retry,reload]=useState(0);
 const url=id&&!trial?"/api/feedback?id="+encodeURIComponent(id):"";
 useEffect(()=>{
  if(!url)return;
  let live=true;
  set(undefined);fail(false);
  request(url).then(data=>{if(live)set(data)}).catch(()=>{if(live)fail(true)});
  return ()=>{live=false};
 },[url,retry]);
 async function save(code:string,value?:Feedback){
  if(trial){
   const updated={...answers,[code]:value};
   try{sessionStorage.setItem(trialKey,JSON.stringify(updated))}catch{/* In memory if tab storage is blocked. */}
   set(updated);
   return;
  }
  if(!url)throw Error("请先打开报告。");
  const answer=value?await request(url,"POST",{code,...value}):await request(url+"&code="+code,"DELETE");
  set(old=>({...old,[code]:value?answer:undefined}));
 }
 return {ready:(url||trial)&&answers?{answers,save,trial}:undefined,error,retry:()=>reload(n=>n+1)};
}

type Props={trialCase?:string,code:string,label:string,stamp:number,store:NonNullable<ReturnType<typeof useFeedback>["ready"]>};
export function RiskFeedback({code,label,stamp,store,trialCase}:Props){
 const answerKey=store.trial&&trialCase?code+"/"+trialCase:code;
 const record=store.answers[answerKey],saved=record?.stamp===stamp?record:undefined;
 const [choice,open]=useState<Verdict>();
 return <div className="riskFeedback">
 {saved?<><span role="status"><Check/>已反馈 · {saved.verdict==="correct"?"判断正确":"误报"}</span>
  <button className="link" onClick={()=>open(saved.verdict)}>查看或修改</button></>:<>
  <span>这条风险判断准确吗？</span>
  <button onClick={()=>open("correct")}><ThumbsUp/>正确</button>
  <button onClick={()=>open("false_positive")}><ThumbsDown/>误报</button></>}
 {choice&&<Editor trial={store.trial} code={code} label={label} initial={choice} saved={saved} close={()=>open(undefined)}
  save={async value=>{await store.save(answerKey,value&&{...value,stamp});open(undefined)}}/>}
 </div>
}

function Editor({trial,code,label,initial,saved,close,save}:{
 trial:boolean,code:string,label:string,initial:Verdict,saved?:Feedback,close:()=>void,save:(v?:Omit<Feedback,"stamp">)=>Promise<void>
}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [verdict,choose]=useState(initial),[reason,write]=useState(saved?.reason||"");
 const [busy,wait]=useState(false),[error,fail]=useState("");
 const correct=verdict==="correct",topic=topicOf(reason);
 useEffect(()=>{
  const el=dialog.current!;
  el.showModal();
  el.querySelector("textarea")?.focus();
  return ()=>el.close();
 },[]);
 async function submit(remove=false){
  if(busy)return;
  if(remove&&!confirm("撤回这条反馈？说明会一并删除。"))return;
  if(!remove&&!reason.trim()){fail("请填写判断依据。");return}
  wait(true);fail("");
  try{await save(remove?undefined:{verdict,reason:reason.trim()})}
  catch(e){fail(e instanceof Error?e.message:"保存失败，请重试。");wait(false)}
 }
 return <dialog ref={dialog} className="feedbackDialog" aria-labelledby="feedbackTitle" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
 <form onSubmit={e=>{e.preventDefault();void submit()}}>
  <div className="between"><h2 id="feedbackTitle">风险反馈</h2><button type="button" disabled={busy} onClick={close} aria-label="关闭反馈"><X/></button></div>
  <p>{code} · {label}</p>
  <div className="feedbackChoices" role="group" aria-label="判断是否准确">
   <button type="button" disabled={busy} aria-pressed={correct} onClick={()=>choose("correct")}><ThumbsUp/>判断正确</button>
   <button type="button" disabled={busy} aria-pressed={!correct} onClick={()=>choose("false_positive")}><ThumbsDown/>误报</button>
  </div>
  <label htmlFor="feedbackReason">{correct?"哪些证据支持这条判断？":"为什么是误报？"}<small>{reason.length} / {feedbackLimit}</small></label>
  <textarea id="feedbackReason" value={reason} onChange={e=>{write(e.target.value);fail("")}} required disabled={busy}
   rows={4} maxLength={feedbackLimit} placeholder={correct?"请说明核对的位置、数据或复算结果。":"请说明遗漏的上下文、计算口径或其他依据。"}/>
  <div className="feedbackHint">{trial?<>试用反馈只在当前标签页暂存，不计入全站统计。{topic&&"原因标签为「"+topic+"」。"}</>:<>全站后续检测会参考该检查项的反馈统计{topic?"和「"+topic+"」标签":""}。说明原文仅自己可见，反馈不会改变本次分级或投稿条件。</>}</div>
  {error&&<div role="alert">{error}</div>}
  <div className="feedbackActions">
   {saved&&<button type="button" disabled={busy} onClick={()=>void submit(true)}>撤回反馈</button>}
   <button type="button" className="outline" onClick={close} disabled={busy}>取消</button>
   <button type="submit" className="primary" disabled={busy}>{busy?"处理中…":saved?"保存修改":"提交反馈"}</button>
  </div>
 </form>
 </dialog>
}
