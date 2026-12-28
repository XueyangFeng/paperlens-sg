import {feedbackRequest,feedbackGuide} from "./feedback.mjs";
import {sign,delivery,sendMaterials,inDelivery} from "./submission.mjs";
import {scan,unpack} from "./code-scan.mjs";
import {recordCost,paperCost,costs} from "./billing.mjs";
import {track,status,events,stop,stopping} from "./activity.mjs";
import {listPapers,withSubmission,labRequest} from './lab.mjs';
import {enqueue,getCitations} from './citation-jobs.mjs';
import {context,db,root,env} from './storage.mjs';
import {GET as papers} from '../app/api/papers/route.ts';
import {randomBytes,randomUUID,scrypt,createHash,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {readFileSync,existsSync,statfsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join,extname} from 'node:path';
import http from 'node:http';
import https from 'node:https';
import {z} from 'zod';
const local=process.env.PAPERLENS_LOCAL==='1'&&process.env.PAPERLENS_PUBLIC!=='yes';
const origin=local?'http://127.0.0.1:18763':'https://47.237.162.135',pwd=promisify(scrypt);
const now=()=>Date.now(),digest=t=>createHash("sha256").update(t).digest("hex");
const adminPath=join(root,"initial-admin.json");
if(existsSync(adminPath)){
 const seed=JSON.parse(readFileSync(adminPath));
 db.prepare("INSERT OR IGNORE INTO users(id,email,hash,role,created) VALUES(?,?,?,'admin',?)").run(randomUUID(),seed.email,seed.hash,now());
}
const json=(o,status=200,headers={})=>Response.json(o,{status,headers});
const fail=(error,status=400)=>json({error},status);
const limits=new Map();
function allow(id,limit,window){
 const t=now(),existing=limits.get(id);
 if(!existing||existing.t<t){limits.set(id,{n:1,t:t+window});return true}
 return ++existing.n<=limit;
}
setInterval(()=>{for(const [key,l] of limits)if(l.t<now())limits.delete(key);db.prepare("DELETE FROM sessions WHERE expires<?").run(now());db.prepare("DELETE FROM charges WHERE created<?").run(now()-86400000)},300000).unref();
const cookie=(token,ttl=43200)=>(local?'paperlens_local=':'__Host-paperlens=')+token+'; Max-Age='+ttl+'; Path=/; '+(local?'':'Secure; ')+'HttpOnly; SameSite=Strict';
const info=u=>u?{email:u.email,role:u.role,created:u.created,lastLogin:u.last_login,enabled:!!env.OPENAI_API_KEY}:null;
function issue(user){
 const token=randomBytes(32).toString('hex');
 db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token),user.id,now()+43200000);
 db.prepare("UPDATE users SET last_login=? WHERE id=?").run(now(),user.id);
 return json({user:info(user)},200,{'Set-Cookie':cookie(token)});
}
async function hashed(value,salt=randomBytes(16).toString('hex')){
 const h=await pwd(value,salt,64,{N:131072,r:8,p:1,maxmem:192*1024*1024});
 return salt+'.'+h.toString('hex');
}
async function matches(hash,password){
 const candidate=await hashed(password,hash.split('.')[0]);
 return timingSafeEqual(Buffer.from(candidate),Buffer.from(hash))
}
const email=z.string().max(180).email();
const good=v=>typeof v==='string'&&v.length>=10&&v.length<=128&&/[a-zA-Z]/.test(v)&&/\d/.test(v);
// Bound memory for password hashing and for multipart uploads. Wait before reading
// large bodies, so queued clients do not occupy an entire file each.
function pool(capacity,backlog){
 let busy=0;
 const waiters=[];
 return async function enter(run){
  if(busy>=capacity){
   if(waiters.length>=backlog)return fail('同时操作的人数较多，请稍后重试。',429);
   await new Promise(resolve=>waiters.push(resolve));
  }else busy++;
  try{return await run()}finally{
   if(waiters.length)waiters.shift()();else busy--;
  }
 }
}
const authSlot=pool(3,36),uploadSlot=pool(2,32),mailSlot=pool(1,4);
const starting=new Map();
async function submit(uid,role,request,lab,activity){
 const queued=starting.get(uid)||0;
 const pending=db.prepare("SELECT count(*) AS n FROM papers WHERE owner=? AND state='pending'").get(uid).n;
 if(queued+pending>=2)return fail("已有两篇正在审阅，请先查看它们的进度。",429);
 const since=now()-86400000;
 if(role!=='admin'){
  if(db.prepare("SELECT COUNT(*) AS n FROM charges WHERE uid=? AND created>?").get(uid,since).n>=3)
   return fail("你的账户在过去 24 小时已提交 3 次检测。",429);
  if(db.prepare("SELECT COUNT(*) AS n FROM charges WHERE created>?").get(since).n>=30)
   return fail("全站过去 24 小时的检测额度已用完，请稍后重试。",429);
 }
 // Reserve both slots before any await. Rejected submissions don't consume quota.
 const reservation=db.prepare("INSERT INTO charges VALUES(?,?)").run(uid,now()).lastInsertRowid;
 starting.set(uid,queued+1);
 let accepted=false;
 try{
  const response=await reportRequest(request,uid,lab,activity);
  accepted=response.ok;
  return response;
 }finally{
  const n=starting.get(uid)-1;
  if(n)starting.set(uid,n);else starting.delete(uid);
  if(!accepted)db.prepare("DELETE FROM charges WHERE rowid=? AND uid=?").run(reservation,uid);
 }
}
async function auth(op,data,user,ip){
 if(!allow('auth:'+ip,90,600000))return fail("请求过于频繁，请稍后再试。",429);
 const addr=String(data.email||'').trim().toLowerCase();
 const pass=data.password;
 if(typeof pass!=="string"||!pass||pass.length>128)return fail("请填写密码。");
 return authSlot(async()=>{
 if(op==='password'){
  if(!user)return fail("请先登录",401);
  if(!good(data.next))return fail("新密码至少 10 位，并包含字母和数字。");
  if(!await matches(user.hash,pass))return fail("原密码不正确。");
  const hash=await hashed(data.next);
  if(!db.prepare('UPDATE users SET hash=? WHERE id=? AND hash=?').run(hash,user.id,user.hash).changes)return fail('密码已更新，请重新登录。',401);
  db.prepare('DELETE FROM sessions WHERE uid=?').run(user.id);
  return issue(user);
 }
 if(!email.safeParse(addr).success)return fail("邮箱格式不正确。");
 if(op==='register'){
  if(!allow('register:'+ip,24,3600000))return fail("请稍后再注册。",429);
  if(!good(pass))return fail("密码至少 10 位，并包含字母和数字。");
  if(data.accepted!==true)return fail("请阅读并确认论文存储与访问说明。");
  const hash=await hashed(pass);
  const add=db.prepare("INSERT OR IGNORE INTO users(id,email,hash,role,created) VALUES(?,?,?,'user',?)").run(randomUUID(),addr,hash,now());
  if(!add.changes)return fail("该邮箱已注册，请登录。",409);
 }else{
  const u=db.prepare("SELECT * FROM users WHERE email=?").get(addr);
  if(!allow('account:'+ip+':'+addr,8,600000))return fail("尝试次数过多，请稍后再试。",429);
  const valid=await matches(u?.hash||'0'.repeat(32)+'.'+'0'.repeat(128),pass);
  if(!u||!valid||db.prepare('SELECT hash FROM users WHERE id=?').get(u.id)?.hash!==u.hash)return fail("邮箱或密码不正确。",401);
 }
 return issue(db.prepare("SELECT * FROM users WHERE email=?").get(addr));
 });
}
const mime={'.woff':'font/woff','.txt':'text/plain;charset=utf-8','.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.svg':'image/svg+xml'};
const log=(u,op,id)=>db.prepare("INSERT INTO admin_log VALUES(?,?,?,?)").run(u.id,op,id,now());
const jobs=new Map();
async function reportRequest(request,userId,lab,activity){
 const key=new URL(request.url).searchParams.get('id');
 const run=()=>context.run({userId,lab,activity,feedbackGuide,delivery,events,recordCost,paperCost,stopping:stopping(key)},()=>papers(request));
 if(!key||request.method!=="POST")return run();
 const jobKey=userId+':'+key;
 let job=jobs.get(jobKey);
 if(!job){job=run().finally(()=>jobs.delete(jobKey));jobs.set(jobKey,job)}
 const response=await job;
 return response.clone();
}
function cancelJob(id,uid){
 return reportRequest(new Request(origin+'/api/papers?id='+id,{method:'POST',headers:{'X-Paperlens':'1'}}),uid);
}
async function serve(req){
 const url=new URL(req.url,origin),path=url.pathname,method=req.method,ip=req.socket.remoteAddress;
 if(!['GET','POST','DELETE','HEAD'].includes(method))return fail('无效请求',405);
 if(!path.startsWith('/api/')){
  const file=path==='/'?'index.html':path.substring(1);
  if(!/^[a-z0-9_.-]+\.(html|js|css|svg|mjs|woff|txt)$/i.test(file)||!['GET','HEAD'].includes(method))return fail('页面不存在',404);
  try{return new Response(await readFile(join(process.cwd(),'www',file)),{headers:{"Content-Type":mime[extname(file)]}})}
  catch{return fail("页面不存在",404)}
 }
 if(url.origin!==origin||req.headers.host!==url.host)return fail('无效请求',403);
 if(!['GET','HEAD'].includes(method)&&(req.headers.origin!==origin||req.headers['x-paperlens']!=='1'))return fail("请从本站操作",403);
 const token=digest(req.headers.cookie?.match(local?/(?:^|; *)paperlens_local=([a-f0-9]{64})(?:;|$)/:/(?:^|; *)__Host-paperlens=([a-f0-9]{64})(?:;|$)/)?.[1]||"");
 const user=db.prepare("SELECT users.* FROM users JOIN sessions ON sessions.uid=users.id WHERE token=? AND expires>?").get(token,now());
 if(!allow(user?'api:'+user.id:'guest:'+ip,360,60000))return fail("请求过于频繁",429);
 if(path==='/api/session'&&method==='GET')return json({user:info(user),enabled:!!env.OPENAI_API_KEY,mai:!!env.MAI_RESPONSES_URL});
 if(path==='/api/logout'&&method==='POST'){
  db.prepare("DELETE FROM sessions WHERE token=?").run(token);
  return json({ok:true},200,{'Set-Cookie':cookie('',0)});
 }
 const op=path.substring(5);
 const isAuth=['login','register','password'].includes(op)&&method==='POST';
 if(!user&&!isAuth)return fail('请先登录。',401);
 const uploading=method==='POST'&&path==='/api/papers'&&!url.searchParams.get('id');
 const scanning=method==='POST'&&path==='/api/code';
 if(uploading||scanning){
  if(!allow('post:'+user.id,20,600000))return fail("提交过于频繁",429);
  return uploadSlot(async()=>{
   if(req.destroyed||!db.prepare("SELECT 1 FROM sessions WHERE token=? AND uid=? AND expires>?").get(token,user.id,now()))return fail("请重新登录",401);
   return dispatch();
  });
 }
 return dispatch();
 async function dispatch(){
 const chunks=[];let bytes=0;
 const limit=isAuth?4096:scanning?10*1024**2:uploading?35*1024**2:path==='/api/citations'?1500000:path==='/api/lab'?8192:4096;
 if(Number(req.headers['content-length'])>limit)return fail('请求内容过大',413);
 if(method==='POST'){
  for await(const chunk of req){bytes+=chunk.length;if(bytes>limit)return fail('请求内容过大',413);chunks.push(chunk)}
 }
 const raw=Buffer.concat(chunks);
 if(isAuth){
  let data;try{data=JSON.parse(raw.toString())}catch{return fail('提交信息不完整')}
  if(!data||typeof data!=='object')return fail('提交信息不完整');
  return auth(op,data,user,ip);
 }
 const id=url.searchParams.get('id');
 if(scanning){
  try{
   const {files,checks,lines}=scan(unpack(raw),null,"");
   return json({files:files.map(f=>f.name),checks,lines});
  }catch(e){return fail(/^[一-龥]/.test(e.message)?e.message:"请上传有效的源码 ZIP。")}
 }
 if(path==='/api/submission'&&method==='POST'&&id){
  let action;try{action=JSON.parse(raw.toString()).action}catch{}
  if(!['send','draft'].includes(action))return fail("请确认发送方式。");
  if(!allow("mail:"+user.id,12,600000))return fail("操作频繁，请稍后重试。",429);
  return mailSlot(()=>sendMaterials(id,user.id,action==="draft",fail,json));
 }
 if(id&&inDelivery(id)&&(method==="DELETE"||method==="POST"&&path==="/api/citations"))return fail("正在准备邮件，请稍后重试。",409);
 if(path==='/api/admin'&&method==='GET'){
  if(user.role!=='admin')return fail("没有管理员权限",403);
  log(user,'dashboard','all');
  return json({users:db.prepare("SELECT id,email,role,created,last_login FROM users ORDER BY created DESC").all(),papers:listPapers(),costs:costs()});
 }
 if(path==='/api/feedback'){
  if(method!=='GET'&&!allow('feedback:'+user.id,90,60000))return fail("操作频繁，请稍后重试。",429);
  return feedbackRequest({id,user,method,url,raw,fail,json});
 }
 if(path==='/api/citations'){
  const paper=db.prepare("SELECT owner FROM papers WHERE id=?").get(id||'');
  const owner=paper&&paper.owner===user.id;
  if(!paper||(!owner&&!(method==='GET'&&user.role==='admin'&&url.searchParams.has('admin'))))return fail("未找到论文",404);
  if(method==='POST'){
   if(!allow('refs:'+user.id,6,3600000))return fail('书目核验过于频繁，请稍后重试。',429);
   if(!raw.length||raw.length>1500000||raw.toString().length>350000)return fail('请检查原稿的文字层。');
   enqueue(id,raw.toString());
  }else if(method!=='GET')return fail('无效请求',405);
  return json({...getCitations(id),owner});
 }
 if(path==='/api/activity'&&method==='POST'){
  if(!allow('stop:'+user.id,25,60000))return fail("操作过于频繁",429);
  const target=stop(user.id,url.searchParams.get('ticket'),id);
  if(!target)return fail("未找到任务",404);
  if(target.state==="pending"){
   const inflight=jobs.get(user.id+":"+target.id);
   if(inflight)await inflight;
   const response=await cancelJob(target.id,user.id);
   if(!response.ok)return fail("取消请求已记录，暂时无法确认模型状态。后台会继续尝试。",503);
   target.state=(await response.json()).state;
  }
  return json(target);
 }
 if(path==='/api/activity'&&method==='GET')return json(status(user.id,url.searchParams.get('ticket')||''));
 if(path==='/api/lab')return labRequest({method,user,url,id,raw,fail,json,log});
 if(path==='/api/papers'&&method==='GET'&&!id){
  const papers=listPapers(user.id);
  return json(url.searchParams.has('costs')?{papers,costs:costs(user.id)}:papers);
 }
 if(path==='/api/papers'&&method==='DELETE'&&id&&db.prepare("SELECT 1 FROM submissions s JOIN papers p ON s.paper=p.id WHERE s.paper=? AND p.owner=?").get(id,user.id))return fail("送审版本已归档，请提交新版。",409);
 if(path!=='/api/papers')return fail('页面不存在',404);
 let uid=user.id;
 if(user.role==='admin'&&id&&method==='GET'&&url.searchParams.has("admin")){
  uid=db.prepare("SELECT owner FROM papers WHERE id=?").get(id)?.owner;
  if(!uid)return fail('论文不存在',404);
  log(user,url.searchParams.has("source")?'source':'report',id);
 }
 const request=new Request(url,{method,headers:{'content-type':req.headers['content-type']||'application/json','x-paperlens':'1','content-length':String(bytes)},body:method==='POST'?raw:undefined});
 if(method==='POST'&&!id){
  const disk=statfsSync(root);
  if(disk.bavail*disk.bsize<3*1024**3)return fail("存储空间不足",507);
  let form;try{form=await request.clone().formData()}catch{return fail('无法读取上传内容。')}
  let data;try{data=JSON.parse(form.get('data'))}catch{return fail('提交内容无效。')}
  if(data?.ai!==true)return fail("请使用 AI 深度检测。");
  const lab=data.lab!==undefined||form.has('archive');
  if(bytes-(lab?form.get('archive')?.size||0:0)>25*1024**2)return fail('论文与解析内容超过 25 MB',413);
  const pledge=await sign(data.pledge,user,form.get("file"));
  if(!pledge)return fail("请阅读并签署学生科研诚信承诺书。");
  const activity=track(uid,url.searchParams.get("ticket"),pledge);
  if(!activity)return fail("请勿重复提交，请查看检测历史。",409);
  const out=lab?await withSubmission(uid,data.lab,form,data.main?.text,ctx=>ctx.info.student===pledge.signer?submit(uid,user.role,request,ctx,activity):fail("签名须与项目学生姓名一致。"),fail):await submit(uid,user.role,request,undefined,activity);
  if(out.ok){
   const created=await out.clone().json();
   if(stopping(created.id))void cancelJob(created.id,uid).catch(()=>{});
   else enqueue(created.id,data.main.text);
  }
  return activity.finish(out);
 }
 return reportRequest(request,uid);
 }
}
async function handle(req,res){
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; worker-src 'self' blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
 res.setHeader('Referrer-Policy','no-referrer');
 try{
  const out=await serve(req);res.statusCode=out.status;out.headers.forEach((v,k)=>res.setHeader(k,v));
  res.end(Buffer.from(await out.arrayBuffer()));
 }catch(e){console.error("request failed",e.name,e.code||"");res.statusCode=500;res.end('{"error":"请求失败，请稍后再试。"}')}
}
let sweeping=false;
setInterval(async()=>{
 if(sweeping)return;sweeping=true;
 try{
  for(const r of db.prepare("SELECT id,owner FROM papers WHERE state='pending' ORDER BY created LIMIT 40").all()){
   const req=new Request(origin+'/api/papers?id='+r.id,{method:'POST',headers:{'X-Paperlens':'1'}});
   await reportRequest(req,r.owner);
  }
 }finally{sweeping=false}
},30000).unref();
http.createServer(handle).listen(18763,'127.0.0.1');
const certRoot='/etc/paperlens/';
const readTLS=()=>({key:readFileSync(certRoot+'private.pem'),cert:readFileSync(certRoot+'public.pem'),minVersion:'TLSv1.2'});
let secure;
function loadTLS(){
 if(!existsSync(certRoot+"public.pem"))return;
 if(!secure)secure=https.createServer(readTLS(),handle).listen(443,'0.0.0.0');
 else secure.setSecureContext(readTLS());
}
if(process.env.PAPERLENS_PUBLIC==='yes'){
 http.createServer(async(req,res)=>{
  const token=req.url.match(/^\/\.well-known\/acme-challenge\/([a-zA-Z0-9_-]+)$/)?.[1];
  if(token){
   try{res.end(await readFile('/var/lib/paperlens-acme/.well-known/acme-challenge/'+token))}
   catch{res.writeHead(404).end()}
  }else if(req.url==='/healthz'){res.end('PaperLens HTTP ready')}
  else if(!secure){res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8'}).end('论文镜正在配置 HTTPS，请稍后访问。')}
  else res.writeHead(308,{Location:origin+'/'}).end()
 }).listen(80,'0.0.0.0');
 loadTLS();process.on('SIGHUP',loadTLS);
}
