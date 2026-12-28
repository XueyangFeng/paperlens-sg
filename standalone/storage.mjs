import {DatabaseSync} from "node:sqlite";
import {AsyncLocalStorage} from "node:async_hooks";
import {readFileSync, mkdirSync} from "node:fs";
import {writeFile,readFile,unlink} from "node:fs/promises";
import {join} from "node:path";
export const root=process.env.PAPERLENS_DATA;
export const context=new AsyncLocalStorage();
export function getChatGPTUser(){return context.getStore()}
const objects=join(root,'objects');
mkdirSync(objects,{recursive:true,mode:0o700});
export const db=new DatabaseSync(join(root,"store.sqlite"));
db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;");
db.exec("CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,hash TEXT NOT NULL,role TEXT NOT NULL,created INTEGER NOT NULL,last_login INTEGER);"+
"CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);"+
"CREATE TABLE IF NOT EXISTS papers(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,created INTEGER NOT NULL,mode TEXT NOT NULL,state TEXT NOT NULL,count INTEGER NOT NULL,job TEXT,extension TEXT NOT NULL);"+
"CREATE TABLE IF NOT EXISTS signed_papers(paper TEXT PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE,signer TEXT NOT NULL,refs TEXT);"+
"CREATE INDEX IF NOT EXISTS ix_papers ON papers(owner,created);"+
"CREATE TABLE IF NOT EXISTS admin_log(actor TEXT,action TEXT,subject TEXT,created INTEGER);"+
"CREATE TABLE IF NOT EXISTS charges(uid TEXT,created INTEGER);");
function path(key){
 if(!/^[a-f0-9-]{36}\/(source|report|complete)$/.test(key))throw Error('invalid storage key');
 return join(objects,key.replace('/','_'));
}
const BUCKET={
 async put(k,v){await writeFile(path(k),v instanceof Blob?Buffer.from(await v.arrayBuffer()):v,{mode:0o600})},
 async get(k){try{return new Response(await readFile(path(k)))}catch(e){if(e.code==="ENOENT")return null;throw e}},
 async delete(keys){for(const k of keys)try{await unlink(path(k))}catch(e){if(e.code!=="ENOENT")throw e}}
};
const DB={prepare(sql){const st=db.prepare(sql);return{bind(...params){return{
 first(field){const row=st.get(...params);return field?row?.[field]:row},
 all(){return{results:st.all(...params)}},run(){
  const onInsert=context.getStore()?.lab?.onInsert;
  const attach=context.getStore()?.activity?.attach;
  if((!onInsert&&!attach)||!sql.startsWith("INSERT INTO papers "))return{meta:st.run(...params)};
  db.exec("BEGIN IMMEDIATE");
  try{
   const meta=st.run(...params);
   onInsert?.(params[0]);
   attach?.(params[0]);
   db.exec("COMMIT");
   return {meta};
  }catch(e){db.exec("ROLLBACK");throw e}
 }
}}}}};
const secret=process.env.CREDENTIALS_DIRECTORY;
// Only the loopback preview may use the MAI extension. Never forward a server key to it.
const maiPort=process.env.PAPERLENS_LOCAL==='1'&&process.env.PAPERLENS_PUBLIC!=='yes'&&process.env.PAPERLENS_MAI_PORT;
if(maiPort&&(!/^[1-9]\d{0,4}$/.test(maiPort)||Number(maiPort)>65535))throw Error("Invalid PAPERLENS_MAI_PORT");
export const env={DB,BUCKET,MAI_RESPONSES_URL:maiPort?`http://127.0.0.1:${maiPort}/v1/responses`:undefined,
 OPENAI_API_KEY:maiPort?"local":secret?readFileSync(join(secret,"openai"),"utf8").trim():""};
