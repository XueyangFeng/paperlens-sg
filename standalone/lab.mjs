import {eligibility} from "./submission.mjs";
import {db} from './storage.mjs';
import {hash,scan,unpack} from './code-scan.mjs';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
db.exec([
 "CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id),student TEXT NOT NULL,name TEXT NOT NULL, UNIQUE(owner,name))",
 "CREATE TABLE IF NOT EXISTS submissions(paper TEXT PRIMARY KEY REFERENCES papers(id) ON DELETE RESTRICT,project TEXT NOT NULL REFERENCES projects(id),version INTEGER NOT NULL,note TEXT NOT NULL,manifest TEXT NOT NULL,body TEXT NOT NULL,archive BLOB NOT NULL, UNIQUE(project,version))",
 "CREATE TABLE IF NOT EXISTS decisions(id INTEGER PRIMARY KEY,paper TEXT NOT NULL REFERENCES submissions(paper),teacher TEXT REFERENCES users(id),created INTEGER NOT NULL,decision TEXT NOT NULL,feedback TEXT NOT NULL)",
 "CREATE INDEX IF NOT EXISTS decisions_by_paper ON decisions(paper,id)"
].join(';'));
const fields="s.project,s.version,s.note,coalesce(g.student,sp.signer) AS student,g.name AS projectName,coalesce((SELECT decision FROM decisions WHERE paper=p.id ORDER BY id DESC LIMIT 1),'待老师审核') AS decision";
const joins=" FROM papers p LEFT JOIN signed_papers sp ON sp.paper=p.id LEFT JOIN submissions s ON p.id=s.paper LEFT JOIN projects g ON g.id=s.project ";
export function listPapers(uid){
 const stmt=db.prepare("SELECT p.id,p.owner,p.title,p.created,p.mode,p.state,p.count,p.extension,c.nanoUsd,"+fields+joins+"LEFT JOIN api_costs c ON c.paper=p.id "+(uid?"WHERE p.owner=? ":"")+"ORDER BY p.created DESC");
 return uid?stmt.all(uid):stmt.all();
}
const label=z.string().trim().min(1).max(120);
const input=z.object({project:z.string().uuid().or(z.literal("")),student:label.max(60),name:label,note:z.string().trim().max(1000)});
const locks=new Set();
export async function withSubmission(owner,raw,form,text,submit,fail){
 const parsed=input.safeParse(raw),zip=form.get('archive'),paper=form.get('file');
 if(!parsed.success||!paper?.size||!zip?.size||zip.size>10485760||!zip.name.toLowerCase().endsWith(".zip")||typeof text!=="string"||text.length>350000)return fail("请提交姓名、项目名、论文和 10 MB 以内的代码 ZIP。");
 const {project,student,name,note}=parsed.data;
 const group=project?db.prepare("SELECT * FROM projects WHERE id=? AND owner=?").get(project,owner):{id:randomUUID(),owner,student,name};
 if(!group)return fail("未找到该项目",404);
 if(!project&&db.prepare("SELECT 1 FROM projects WHERE owner=? AND name=?").get(owner,name))return fail("项目名已存在，请选择已有项目提交下一版。",409);
 if(project&&!note)return fail("请说明这一版修改了哪些内容。");
 const lock=owner+":"+group.name;
 if(locks.has(lock))return fail("这个项目正在提交中，请勿重复提交。",409);
 locks.add(lock);
 try{
  const previous=db.prepare("SELECT paper,version,manifest,body FROM submissions WHERE project=? ORDER BY version DESC LIMIT 1").get(group.id);
  const archive=Buffer.from(await zip.arrayBuffer()),version=(previous?.version||0)+1;
  let analysis;
  try{analysis=scan(unpack(archive),previous&&JSON.parse(previous.manifest),hash(Buffer.from(await paper.arrayBuffer())))}
  catch(e){return fail(/^[\u4e00-\u9fff]/.test(e.message)?e.message:"代码包格式无效。请检查 ZIP 和 Notebook 文件。")}
  const {excerpts,...summary}=analysis;
  const info={...summary,project:group.id,student:group.student,name:group.name,note,version,zipHash:hash(archive)};
  if(previous&&text.trim()&&previous.body.trim()){
   const parts=s=>new Set(s.split(/\n+/).map(x=>x.trim().replace(/\s+/g,' ')).filter(x=>x.length>12));
   const before=parts(previous.body),after=parts(text);
   const diff=(a,b)=>{const lines=[...a].filter(l=>!b.has(l));return {count:lines.length,examples:lines.slice(0,8).map(l=>l.slice(0,240))}};
   info.delta={added:diff(after,before),removed:diff(before,after)};
  }
  return await submit({info,excerpts,onInsert(id){
   if(!project)db.prepare("INSERT INTO projects VALUES(?,?,?,?)").run(group.id,owner,student,name);
   db.prepare("INSERT INTO submissions VALUES(?,?,?,?,?,?,?)").run(id,group.id,version,note,JSON.stringify({files:info.files,paperHash:info.paperHash}),text,archive);
  }});
 }finally{locks.delete(lock)}
}
const review=z.object({decision:z.enum(["退回修改","同意投稿","待老师审核"]),feedback:z.string().trim().max(1000),last:z.number().int().nonnegative()});
export async function labRequest({method,user,url,id,raw,fail,json,log}){
 const admin=user.role==="admin"&&url.searchParams.has("admin");
 const row=db.prepare("SELECT p.id,p.owner,p.state,"+fields+joins+"WHERE p.id=? AND s.paper IS NOT NULL").get(id||"");
 if(!row||!admin&&row.owner!==user.id)return fail("未找到送审记录",404);
 const versions=db.prepare("SELECT paper,version,title,created,state FROM submissions JOIN papers ON paper=id WHERE project=? ORDER BY version DESC").all(row.project);
 const history=()=>db.prepare("SELECT id,decision,feedback,created FROM decisions WHERE paper=? ORDER BY id DESC").all(id);
 if(method==="POST"){
  if(!admin)return fail("仅管理员可以审核",403);
  let data;try{data=review.parse(JSON.parse(raw.toString()))}catch{return fail("请检查审核意见和状态。")}
  if(data.decision==="同意投稿"){
   const {issue}=await eligibility(id);
   if(issue)return fail(issue,409);
  }
  if((history()[0]?.id||0)!==data.last)return fail("审核意见已更新，请刷新后重试。",409);
  if(data.decision==="同意投稿"&&(row.state!=="done"||db.prepare("SELECT paper FROM submissions WHERE project=? ORDER BY version DESC LIMIT 1").get(row.project).paper!==id||db.prepare("SELECT 1 FROM citations WHERE id=? AND state IN ('running','cancelled','failed')").get(id)))return fail("仅能批准完成检测的最新版本。",409);
  if(data.decision==="退回修改"&&!data.feedback)return fail("请写明需要修改的地方。");
  db.prepare("INSERT INTO decisions(paper,teacher,created,decision,feedback) VALUES(?,?,?,?,?)").run(id,user.id,Date.now(),data.decision,data.feedback);
  log(user,'decision',id);
 }else if(method!=="GET")return fail("操作不支持",405);
 if(admin)log(user,'submission',id);
 if(method==="GET"&&(url.searchParams.has('zip')||url.searchParams.has("file"))){
  const archive=db.prepare("SELECT archive FROM submissions WHERE paper=?").get(id).archive;
  if(url.searchParams.has("zip"))return new Response(archive,{headers:{"Content-Type":"application/zip","Content-Disposition":'attachment; filename="code-v'+row.version+'.zip"'}});
  const file=url.searchParams.get('file');
  if(!/^\d{1,3}$/.test(file))return fail("无效文件");
  const entry=unpack(Buffer.from(archive),Number(file))[Number(file)];
  if(entry?.text==null)return fail("该文件不支持在线预览。");
  return json({name:entry.name,text:entry.text});
 }
 return json({versions,history:history()});
}
