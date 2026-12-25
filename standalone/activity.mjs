import {db} from './storage.mjs';
import {randomUUID} from 'node:crypto';
db.exec("CREATE TABLE IF NOT EXISTS activity(uid TEXT NOT NULL,ticket TEXT NOT NULL,paper TEXT UNIQUE REFERENCES papers(id) ON DELETE CASCADE,created INTEGER NOT NULL,events TEXT NOT NULL,error TEXT,PRIMARY KEY(uid,ticket))");
db.exec("CREATE TABLE IF NOT EXISTS stops(paper TEXT PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE)");
// Give tasks started on the previous release a log without inventing earlier events.
for(const p of db.prepare("SELECT id,owner,created FROM papers WHERE state='pending' AND id NOT IN (SELECT paper FROM activity WHERE paper IS NOT NULL)").all()){
 db.prepare("INSERT OR IGNORE INTO activity VALUES(?,?,?,?,?,NULL)").run(p.owner,randomUUID(),p.id,p.created,JSON.stringify([{time:p.created,text:"已创建检测任务"}]));
}
export const stopping=(id)=>!!db.prepare("SELECT 1 FROM stops WHERE paper=?").get(id||"");
export function stop(uid,ticket,id){
 if(!id){
  if(!valid(ticket))return null;
  const row=lookup.get(uid,ticket);
  if(!row){
   db.prepare("INSERT INTO activity VALUES(?,?,NULL,?,'[]','已取消')").run(uid,ticket,Date.now());
   return {state:"cancelled"};
  }
  if(!row.paper){
   db.prepare("UPDATE activity SET error='已请求取消' WHERE uid=? AND ticket=?").run(uid,ticket);
   return {state:"stopping"};
  }
  id=row.paper;
 }
 const paper=db.prepare("SELECT state FROM papers WHERE owner=? AND id=?").get(uid,id);
 if(!paper)return null;
 if(paper.state==="pending")db.prepare("INSERT OR IGNORE INTO stops VALUES(?)").run(id);
 db.prepare("UPDATE citations SET state='cancelled',stamp=stamp+1 WHERE id=? AND state='running'").run(id);
 return {id,state:paper.state};
}
const lookup=db.prepare("SELECT paper,events,error,created FROM activity WHERE uid=? AND ticket=?");
const byPaper=db.prepare("SELECT events FROM activity WHERE uid=? AND paper=?");
const valid=s=>/^[0-9a-f-]{36}$/.test(s);
export function track(uid,requested,pledge){
 const ticket=requested||randomUUID();
 if(!valid(ticket))return null;
 db.prepare("DELETE FROM activity WHERE paper IS NULL AND created<?").run(Date.now()-86400000);
 if(!db.prepare("INSERT OR IGNORE INTO activity VALUES(?,?,NULL,?,'[]',NULL)").run(uid,ticket,Date.now()).changes)return null;
 const items=[];
 const record=text=>{
  items.push({time:Date.now(),text});
  db.prepare("UPDATE activity SET events=? WHERE uid=? AND ticket=?").run(JSON.stringify(items),uid,ticket);
 };
 record("服务器已收到上传材料");
 return {record,items,pledge,
  cancelled:()=>lookup.get(uid,ticket)?.error==="已请求取消",
  attach(id){
   db.prepare("INSERT INTO signed_papers(paper,signer) VALUES(?,?)").run(id,pledge.signer);
   record("检测任务已保存，开始接收逐项结果");
   if(lookup.get(uid,ticket)?.error==="已请求取消")db.prepare("INSERT OR IGNORE INTO stops VALUES(?)").run(id);
   db.prepare("UPDATE activity SET paper=?,error=NULL WHERE uid=? AND ticket=?").run(id,uid,ticket);
  },
  async finish(response){
   if(!response.ok){
    const msg=await response.clone().json().catch(()=>({}));
    db.prepare("UPDATE activity SET error=? WHERE uid=? AND ticket=?").run(msg.error||"提交失败，请重试。",uid,ticket);
   }
   return response;
  }
 };
}
export function status(uid,ticket){
 const row=valid(ticket)&&lookup.get(uid,ticket);
 if(!row)return {events:[]};
 return {id:row.paper,events:JSON.parse(row.events),error:row.error||(!row.paper&&Date.now()-row.created>900000?"提交未确认，请先查看检测历史。":"")};
}
export function events(uid,id,report,state){
 const row=byPaper.get(uid,id);
 if(!row)return [];
 const items=JSON.parse(row.events),last=items.at(-1);
 const n=report.processed?.length||0;
 const check=report.modelCheck;
 if(check&&state==="pending"&&!last?.final&&n===0&&!last?.count&&(last?.stage!==check.state||check.at-last.time>=300000)){
  items.push({time:check.at,text:check.state==="queued"?"模型服务已确认，任务仍在排队":"模型服务已确认，仍在处理，尚未返回首批结果",stage:check.state});
  db.prepare("UPDATE activity SET events=? WHERE uid=? AND paper=?").run(JSON.stringify(items),uid,id);
 }
 if(!last?.final&&(state!=="pending"||n>(last?.count||0))){
  const final=state!=="pending";
  const text=state==="cancelled"?"已取消检测，未完成的检查不计为通过":state==="failed"?"模型未返回完整结果，已保留可用记录":(final?"模型审阅已结束":"收到新结果")+" · 已复核论文 "+n+" 项"+(report.codeReview?"、代码对照 "+report.codeReview.length+" 项":"");
  items.push({time:Date.now(),text,count:n,final});
  db.prepare("UPDATE activity SET events=? WHERE uid=? AND paper=?").run(JSON.stringify(items),uid,id);
 }
 return items;
}
