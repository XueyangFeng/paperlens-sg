import {env} from "cloudflare:workers";
import {getChatGPTUser} from "../../chatgpt-auth";
import {startStream,localResult,preview,observed,forget,applyItems,applyCode,jointSchema,jointInstructions,instructions,schema,statuses} from "../../review";
import {model,type Report} from "../../checks";
import {candidates,reconcile,reviewSkill} from "../../review-skill";
import {analyze} from "../../analyze";
import {z} from "zod";
import {Buffer} from "node:buffer";
export const dynamic="force-dynamic";
const entry=z.object({name:z.string().min(1).max(300),text:z.string().max(350000),notes:z.array(z.string().max(500)).max(12),
 images:z.array(z.object({loc:z.string().max(300),key:z.string().max(200)})).max(300),
 curves:z.array(z.object({loc:z.string().max(150),v:z.array(z.number().finite()).max(350000)})).max(300)});
const input=z.object({main:entry,ref:entry.optional(),ai:z.boolean(),title:z.string().trim().min(1).max(180)});
const result=z.object({reviewed:z.array(z.string()),unknown:z.array(z.string()),na:z.array(z.string()),findings:z.array(z.object({
 code:z.string(),where:z.string(),evidence:z.string(),advice:z.string(),priority:z.enum(["优先复核","建议复核","信息提示"])
}))});
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const json=(obj:unknown,status=200)=>Response.json(obj,{status,headers});
const fail=(error:string,status=400)=>json({error},status);
async function api(path="",method="GET",body?:unknown){
 if(path.startsWith("/mai_")||env.MAI_RESPONSES_URL&&path){
  const job=path.split("/")[1];
  if(method==="DELETE"){forget(job);return Response.json({deleted:true})}
  return Response.json(localResult(job,path.endsWith("/cancel")));
 }
 const url=env.MAI_RESPONSES_URL||"https://api.openai.com/v1/responses";
 return fetch(url+path,{method,redirect:"error",
  signal:env.MAI_RESPONSES_URL?AbortSignal.timeout(7200000):method==="GET"&&!path.includes("stream=true")?AbortSignal.timeout(20000):undefined,
  headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.OPENAI_API_KEY},
  body:body?JSON.stringify(body):undefined});
}
type Row={id:string,title:string,created:number,mode:string,state:string,count:number,job:string|null,extension:string};
const find=(db:D1Database,user:string,id:string)=>db.prepare("SELECT id,title,created,mode,state,count,job,extension FROM papers WHERE id=? AND owner=?").bind(id,user).first<Row>();
async function handle(req:Request){
 const account=await getChatGPTUser();
 const user=account?.userId;
 const local=account as {
  feedbackGuide?:()=>string,
  recordCost?:(id:string,uid:string,created:number,model:string,usage:unknown)=>void,
  paperCost?:(id:string,uid:string)=>Report["cost"],
  delivery?:(id:string)=>Report["delivery"],
  stopping?:boolean,activity?:{pledge?:Report["pledge"],cancelled:()=>boolean,record:(t:string)=>void,items:Report["events"]},events?:(uid:string,id:string,r:Report,state:string)=>Report["events"]}|null;
 const activity=local?.activity;
 const lab=(account as {lab?:{info:NonNullable<Report["lab"]>,excerpts:unknown[]}}|null)?.lab;
 if(!user)return fail("请先登录个人账户",401);
 const receipt=(paper:string,created:number)=>({model:actual,usage}:{model?:string,usage?:unknown})=>{
  if(usage)local?.recordCost?.(paper,user,created,actual||model,usage);
 };
 const db=env.DB!,bucket=env.BUCKET!;
 const url=new URL(req.url),id=url.searchParams.get("id")||"";
 if(req.method!=="GET"&&req.headers.get("X-Paperlens")!=="1")return fail("请在站内操作",403);
 if(req.method==="POST"&&!id){
  if(Number(req.headers.get("content-length"))>(lab?35:25)*1024*1024)return fail("文件与解析结果过大，请拆分后重试");
  const data=await req.formData(),raw=data.get("data"),file=data.get("file");
  if(typeof raw!=="string"||raw.length>7500000||!file||typeof file==="string"||file.size>15*1024*1024)return fail("文件或数据大小超限");
  const parsed=input.safeParse(JSON.parse(raw));if(!parsed.success)return fail("论文数据不完整或过大");
  const {main,ref,ai,title}=parsed.data;
  const extension=file.name.split(".").pop()?.toLowerCase()||"";
  if(!["txt","md","docx","pdf"].includes(extension))return fail("文件格式无效");
  if(ai&&!env.OPENAI_API_KEY)return fail("尚未连接 OpenAI API，未启动 AI 审阅。",503);
  if(main.text.replace(/〔第 \d+ 页〕/g,"").trim().length<15&&!main.curves.length&&!(extension==="pdf"&&ai))return fail("可提取的正文过少。请上传带文字层的文档或粘贴正文。");
  activity?.record("原稿已解析 · "+main.text.length+" 字符"+(lab?"，已扫描 "+lab.info.lines+" 行源码":""));
  const report=analyze(main,ref);
  activity?.record("已核算 "+report.ran.length+" 项数值、图表与文本检查");
  report.title=title;
  if(activity?.pledge)report.pledge=activity.pledge;
  if(lab)report.lab=lab.info;
  const key=crypto.randomUUID(),source=key+"/source",target=key+"/report";
  let job:string|null=null;
  if(ai){
   report.processed=[];
   const usage=await db.prepare("SELECT count(*) n FROM papers WHERE owner=? AND state='pending'").bind(user).first<number>("n");
   if(usage&&usage>=2)return fail("已有两篇正在审阅，请先查看它们的进度。",429);
   const content:unknown[]=[{type:"input_text",text:JSON.stringify({核算记录:report.basis,范围:report.notes,程序候选:candidates(report),对照材料:ref?.text,主论文:extension==="pdf"?"见附件":main.text})}];
   if(extension==="pdf")content.push({type:"input_file",filename:"paper.pdf",file_data:"data:application/pdf;base64,"+Buffer.from(await file.arrayBuffer()).toString('base64')});
   if(lab)content.push({type:"input_text",text:JSON.stringify({源码片段:lab.excerpts,静态核对:lab.info.checks})});
   if(activity?.cancelled())return fail("已取消",409);
   activity?.record("正在提交模型审阅请求");
   const mai=!!env.MAI_RESPONSES_URL;
   const response=await api("","POST",{model,reasoning:{effort:"max"},...mai?{store:false}:{background:true,store:true},stream:true,instructions:[instructions,reviewSkill,lab?jointInstructions:"",local?.feedbackGuide?.()].filter(Boolean).join("\n"),input:[{role:"user",content}],text:{format:{type:"json_schema",name:"integrity_review",strict:true,schema:lab?jointSchema:schema}}}).catch(error=>{
    if(!mai)throw error;
    return null;
   });
   if(!response)return fail("连接 MAI LLM Proxy 失败，请在 VS Code 中启动代理并检查 Copilot 登录状态。",502);
   if(!response.ok&&mai){
    await response.body?.cancel();
    return fail("MAI LLM Proxy 未接受请求（"+response.status+"），请检查 Copilot 登录状态、模型权限和文件大小。",502);
   }
   if(!response.ok)return fail("OpenAI 未接受请求（"+response.status+"），请核对模型权限、API 配额和文件大小。未切换模型。",502);
   job=await startStream(response,receipt(key,report.created),mai?"mai_"+key:undefined);
   if(!job)throw Error();
   report.mode="GPT-6.3 Astra · Max · 深度检测中";
  }
  try{
   await bucket.put(source,file);
   await bucket.put(target,JSON.stringify(report));
   await db.prepare("INSERT INTO papers (id,owner,title,created,mode,state,count,job,extension) VALUES(?,?,?,?,?,?,?,?,?)")
   .bind(key,user,title,report.created,ai?"GPT-6.3 Astra · Max":"规则筛查",job?"pending":"done",report.findings.length,job,extension).run();
  }catch(e){await bucket.delete([source,target]);if(job){await api("/"+job+"/cancel","POST").catch(()=>{});forget(job)}throw e}
  if(activity)report.events=activity.items;
  return json({id:key,report,state:job?"pending":"done"});
 }
 if(req.method==="GET"&&!id){
  const list=await db.prepare("SELECT id,title,created,mode,state,count,extension FROM papers WHERE owner=? ORDER BY created DESC").bind(user).all();
  return json(list.results);
 }
 const row=await find(db,user,id);if(!row)return fail("未找到论文",404);
 if(req.method==="DELETE"){
  if(row.job&&env.OPENAI_API_KEY){
   forget(row.job);
   if(row.state==="pending"){
    let up=await api("/"+row.job+"/cancel","POST").catch(()=>null);
    if(!up?.ok&&local?.recordCost)up=await api("/"+row.job).catch(()=>null);
    const result=up?.ok?await up.json().catch(()=>null) as any:null;
    if(result&&!["queued","in_progress"].includes(result.status))receipt(id,row.created)(result);
   }
   await api("/"+row.job,"DELETE").catch(()=>{});
  }
  await bucket.delete([id+"/report",id+"/source",id+"/complete"]);
  await db.prepare("DELETE FROM papers WHERE owner=? AND id=?").bind(user,id).run();
  return json({ok:true});
 }
 if(req.method==="GET"&&url.searchParams.has("source")){
  const src=await bucket.get(id+"/source");if(!src)return fail("原稿不存在",404);
  return new Response(src.body,{headers:{...headers,"Content-Type":"application/octet-stream","Content-Disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(row.title+"."+row.extension)}});
 }
 const report=await (await bucket.get(id+(row.job&&row.state!=="pending"?"/complete":"/report")))?.json<Report>();
 if(!report)return fail("报告暂不可读",404);
 if(req.method==="GET"&&url.searchParams.has("figure")){
  const i=url.searchParams.get("figure")||"";
  if(!/^\d{1,2}$/.test(i))return fail("无效图号");
  const img=report.comparison?.charts?.[Number(i)]?.src;
  const data=img?.match(/^data:image\/jpeg;base64,([a-zA-Z0-9+/=]+)$/)?.[1];
  if(!data)return fail("图像不存在",404);
  return new Response(new Uint8Array(Buffer.from(data,"base64")),{headers:{...headers,"Content-Type":"image/jpeg"}});
 }
 if(req.method==="POST"&&row.state==="pending"&&row.job){
  if(!env.OPENAI_API_KEY)return fail("API 暂未连接",503);
  let up=local?.stopping?await api("/"+row.job+"/cancel","POST"):await api("/"+row.job);
  if(local?.stopping&&!up.ok)up=await api("/"+row.job);
  if(!up.ok&&up.status!==404)return fail("暂时无法刷新模型进度，请稍后重试",502);
  const res=up.ok?await up.json() as any:{status:"failed"};
  if(["queued","in_progress"].includes(res.status)){
   const path="/"+row.job+"?stream=true";
   observed(row.job,res.status,local?.events&&!local.stopping&&!env.MAI_RESPONSES_URL?()=>api(path):undefined,receipt(id,row.created));
  }else{
   receipt(id,row.created)(res);
   if(res.status==="cancelled"||res.status==="canceled"){
    preview(row.job,report);report.streaming=false;
    row.state="cancelled";report.mode="已取消 · 检测未完成";report.notes.push("已取消本轮检测，保留已有记录。未完成的项目不能视为通过。");
   }else try{
    if(res.status!=="completed")throw Error();
    const body=res.output.flatMap((x:any)=>x.content||[]).find((x:any)=>x.type==="output_text");
    const parsed=JSON.parse(body.text);
    if(Array.isArray(parsed.items)){
     if(!applyItems(report,parsed.items,true))throw Error();
    }else{
    const r=result.parse(parsed);
    const filter=(a:string[])=>statuses.filter(x=>a.includes(x.code)).map(x=>x.code);
    report.reviewed=filter(r.reviewed);
    report.unknown=filter(r.unknown);report.na=filter(r.na);
    report.findings.push(...r.findings.filter(f=>report.reviewed?.includes(f.code)));
    }
    if(!applyCode(report,parsed.codeReview))throw Error();
    if(Array.isArray(parsed.items))reconcile(report,parsed.exclusions);
    report.mode="GPT-6.3 Astra · Max";row.state="done";
   }catch{
    row.state="failed";report.mode="深度检测未完成";report.notes.push("未收齐完整有效的逐项依据，已保留可用记录，请重检。");
   }
   forget(row.job);
   await bucket.put(id+"/complete",JSON.stringify(report));
   const change=await db.prepare("UPDATE papers SET count=?,state=? WHERE id=? AND owner=? AND state='pending'").bind(report.findings.length,row.state,id,user).run();
   if(!change.meta.changes&&!(await find(db,user,id)))await bucket.delete(id+"/complete");
   if(change.meta.changes)await api("/"+row.job,"DELETE").catch(()=>{});
  }
 }
 if(row.job&&row.state==="pending")preview(row.job,report);
 if(report.comparison?.charts)report.comparison.charts=report.comparison.charts.map(({label},i)=>({
  label,src:"/api/papers?id="+encodeURIComponent(row.id)+"&figure="+i+(url.searchParams.has("admin")?"&admin=1":"")
 }));
 if(local?.delivery)report.delivery=local.delivery(id);
 if(local?.paperCost)report.cost=local.paperCost(id,user);
 if(local?.events)report.events=local.events(user,id,report,row.state);
 return json({report,state:row.state,id});
}
async function route(req:Request){try{return await handle(req)}catch{return fail("操作未完成，请检查文件格式、存储及网络后重试。",500)}}
export {route as GET,route as POST,route as DELETE};
