import {db} from './storage.mjs';
import {extractReferences} from './bibliography.mjs';
import {search} from './catalogs.mjs';
import {decide} from './match.mjs';
db.exec('CREATE TABLE IF NOT EXISTS citations(id TEXT PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE, stamp INTEGER NOT NULL, state TEXT NOT NULL, payload TEXT NOT NULL)');
const get=db.prepare('SELECT * FROM citations WHERE id=?');
export function getCitations(id){
 const row=get.get(id);
 return row?{stamp:row.stamp,state:row.state,...JSON.parse(row.payload)}:{state:'absent',rows:[],warnings:[]};
}
export function enqueue(id,text){
 if(get.get(id)?.state==='running')return;
 // A signed paper must always be checked against the original bibliography.
 const signed=db.prepare("SELECT refs FROM signed_papers WHERE paper=?").get(id);
 let data;
 if(signed?.refs)data=JSON.parse(signed.refs);
 else{
  try{data=extractReferences(text)}catch{data={rows:[],warnings:['解析书目失败，请检查原文排版。']}}
  if(signed)db.prepare("UPDATE signed_papers SET refs=? WHERE paper=?").run(JSON.stringify(data),id);
 }
 if(!data.rows.length&&get.get(id))return;
 db.prepare('INSERT OR REPLACE INTO citations VALUES(?,?,?,?)').run(id,Date.now(),data.rows.length?'running':'done',JSON.stringify(data));
 setImmediate(next);
}
const update=db.prepare('UPDATE citations SET state=?, payload=? WHERE id=? AND stamp=?');
const active=new Set();
async function next(){
 if(active.size>=2)return;
 const job=db.prepare("SELECT id,stamp FROM citations WHERE state='running' ORDER BY stamp LIMIT 3").all().find(x=>!active.has(x.id));
 if(!job)return;
 const {id,stamp}=job;
 active.add(id);
 try{
  const data=JSON.parse(get.get(id).payload);
  const indexes=data.rows.map((r,i)=>r.status?-1:i).filter(i=>i>=0);
  const run=async()=>{
   while(indexes.length){
    const i=indexes.shift(),r=data.rows[i];
    if(db.prepare('SELECT stamp FROM citations WHERE id=?').get(id)?.stamp!==stamp)return;
    try{data.rows[i]=decide(r,await search(r))}
    catch{data.rows[i]={...r,status:'unknown',reason:'文献记录处理失败，无法判断。',evidence:[]}}
    update.run(data.rows.every(x=>x.status)?'done':'running',JSON.stringify(data),id,stamp)
   }
  };
  await Promise.all([run(),run(),run()]);
 }catch{
  db.prepare("UPDATE citations SET state='failed' WHERE id=? AND stamp=?").run(id,stamp);
 }finally{active.delete(id);setImmediate(next)}
}
setInterval(next,10000).unref();
setImmediate(next);
