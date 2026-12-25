import {zipSync,strToU8} from "fflate";
import {fork} from "node:child_process";
import {tmpdir} from "node:os";
import {resolve,join} from "node:path";
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import http from "node:http";
import assert from "node:assert/strict";
import {once} from "node:events";
import {unpack,scan} from "../standalone/code-scan.mjs";
const root=mkdtempSync(join(tmpdir(),"paperlens-fixture-"));
writeFileSync(join(root,"openai"),"fake");
const origin="https://47.237.162.135";
const child=fork(resolve("tests/multiuser.mjs"),["--fixture",resolve(process.env.TEST_BUNDLE||"outputs/sg/server.cjs")],{cwd:resolve(process.env.TEST_BUNDLE||"outputs/sg/server.cjs",".."),env:{PATH:process.env.PATH,TMPDIR:tmpdir(),PAPERLENS_DATA:root,CREDENTIALS_DIRECTORY:root},execArgv:['--no-warnings']});
const {port}=await new Promise(ok=>child.on("message",m=>m.port&&ok(m)));
const db=new DatabaseSync(join(root,"store.sqlite"));
async function send(u,path,body,method=body?"POST":"GET",check=200){
 const headers={host:new URL(origin).host,origin,cookie:u.cookie||"","x-paperlens":"1"};
 if(body instanceof FormData){
  const request=new Request(origin,{method,body});
  headers["content-type"]=request.headers.get("content-type");body=Buffer.from(await request.arrayBuffer());
 }else if(body&&!Buffer.isBuffer(body)){body=JSON.stringify(body);headers['content-type']='application/json'}
 return await new Promise((ok,bad)=>{
  const r=http.request({hostname:"127.0.0.1",port,path:"/api/"+path,method,headers},res=>{
   const chunks=[];res.on("data",b=>chunks.push(b));res.on("end",()=>{
    const raw=Buffer.concat(chunks);
    if(res.headers["set-cookie"])u.cookie=res.headers["set-cookie"][0].split(";")[0];
    if(res.statusCode!==check)return bad(Error([path,check,res.statusCode,raw.toString().slice(0,120)].join(" ")));
    ok(res.headers["content-type"].includes("json")?JSON.parse(raw):raw);
   })
  });r.on('error',bad);r.end(body)
 });
}
const user={},other={},teacher={};
const pack=files=>Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,strToU8(v)]))));
const a=pack({"main.py":"acc = [0.8, 0.7, 0.9]\nmodel.fit(x_test,y)\n","README.md":"test","params.yaml":"a: 1"});
const b=pack({"main.py":"model.fit(x_train,y)\n","README.md":"test","requirements.txt":"numpy"});
function draft(zip,project="",marker="CASEONE"){
 const f=new FormData(),text="This is the research paper for "+marker+" with many experiments.";
 f.append("archive",new Blob([zip]),"source.zip");f.append("file",new Blob([text]),"example.txt");
 f.append("data",JSON.stringify({lab:{student:"同学甲",name:"课程实验",project,note:"修改了训练配置"},pledge:{signer:"同学甲",accepted:true,version:"1"},ai:true,title:marker,main:{name:"example.txt",text,notes:[],images:[],curves:[]}}));
 return f;
}
try{
 for(const u of [user,other,teacher]){
  u.email=randomUUID()+"@example.invalid";
  await send(u,"register",{email:u.email,password:randomUUID()+"Ac7",accepted:true});
 }
 db.prepare("UPDATE users SET role='admin' WHERE email=?").run(teacher.email);
 const {checks}=scan(unpack(a),null,"hash");
 assert.equal(checks.length,11);assert.equal(checks[1].count,1);assert.equal(checks[2].hits[0].line,2);
 for(const zip of [pack({"../main.py":"train"}),pack({".env":"test","main.py":"print(1)"}),pack({"README":"hello"}),Buffer.from("not a zip"),pack({"main.py":"x".repeat(4200000)})])await send(user,"papers",draft(zip),"POST",400);
 const unsigned=draft(a);
 const unsignedData=JSON.parse(unsigned.get("data"));delete unsignedData.pledge;
 unsigned.set("data",JSON.stringify(unsignedData));
 await send(user,"papers",unsigned,"POST",400);
 const bad=draft(a);
 bad.set("data",JSON.stringify({...unsignedData,pledge:{signer:"同学乙",version:"1",accepted:true}}));
 await send(user,"papers",bad,"POST",400);
 const scanned=await send(user,"code",a);
 assert.equal(scanned.checks.length,11);assert.equal(scanned.checks[2].hits[0].line,2);
 assert.deepEqual(await send(user,"papers"),[]);
 const ticket=randomUUID();
 const v1=await send(user,"papers?ticket="+ticket,draft(a)),project=v1.report.lab.project;
 assert.equal((await send(user,"activity?ticket="+ticket)).id,v1.id);
 assert.equal((await send(other,"activity?ticket="+ticket)).id,undefined);
 assert.equal(v1.report.events.length,5);
 assert.equal(v1.report.lab.version,1);
 assert.equal(v1.report.pledge.signer,"同学甲");assert.equal(v1.report.pledge.email,user.email);
 assert.equal(v1.report.pledge.paperHash,v1.report.lab.paperHash);
 await send(user,"submission?id="+v1.id,{action:"draft"},"POST",409);
 await send(other,"submission?id="+v1.id,{action:"send"},"POST",404);
 assert.equal((await send(user,"papers"))[0].student,"同学甲");
 const key="lab?id="+v1.id,admin=key+"&admin=1";
 for(const path of [key,admin,admin+"&zip",key+"&file=0","papers?id="+v1.id+"&admin=1&source=1"])await send(other,path,null,"GET",404);
 await send(other,"papers",draft(b,project),"POST",404);
 await send(user,"papers?id="+v1.id,null,"DELETE",409);
 const approve={last:0,decision:"同意投稿",feedback:"可以投稿"};
 await send(user,admin,approve,"POST",403);
 await send(teacher,admin,approve,"POST",409);
 const result=await send(user,"papers?id="+v1.id,{});assert.equal(result.state,"done");
 assert.equal(result.report.processed.length,336);
 assert.deepEqual(result.report.cost,{input:12000,cached:2000,writes:3000,output:2000,nanoUsd:166800000});
 assert.equal(result.report.codeReview.length,80);assert.equal(result.report.codeReview[1].status,"材料不足");
 assert.deepEqual(await send(teacher,admin+"&zip"),a);
 assert((await send(teacher,admin+"&file=0")).text.includes("x_test"));
 const returned=await send(teacher,admin,{...approve,decision:"退回修改",feedback:"修改训练集"});
 await send(teacher,admin,approve,"POST",409);
 assert.equal((await send(user,key)).history[0].feedback,"修改训练集");
 const v2=await send(user,"papers",draft(b,project,"CASETWO"));
 const l=v2.report.lab;assert.equal(l.version,2);assert.equal(l.paperChange,"文件有变化");
 assert.deepEqual(l.files.map(f=>f.change),["修改","未变","新增"]);assert.deepEqual(l.removed,["params.yaml"]);
 await send(teacher,admin,{...approve,last:returned.history[0].id},"POST",409);
 const latest=await send(user,"papers?id="+v2.id,{});assert.equal(latest.state,"done");
 const delivery="submission?id="+v2.id;
 const original=readFileSync(join(root,"objects",v2.id+"_complete"),"utf8");
 const replace=r=>writeFileSync(join(root,"objects",v2.id+"_complete"),JSON.stringify(r));
 const record=JSON.parse(original);
 replace({...record,pledge:undefined});
 await send(user,delivery,{action:"send",signer:"forged"},"POST",409);
 for(const priority of ["优先复核","建议复核","信息提示"]){
  replace({...record,findings:[{code:"A02",priority,category:"报告或制图错误",where:"表格",evidence:"示例",advice:"请核验"}]});
  await send(user,delivery,{action:"send",risks:0},"POST",409);
  await send(teacher,"lab?admin=1&id="+v2.id,approve,"POST",409);
 }
 replace(record);
 const refs=db.prepare("SELECT payload FROM citations WHERE id=?").get(v2.id);
 db.prepare("UPDATE citations SET payload=? WHERE id=?").run(JSON.stringify({warnings:[],rows:[{n:1,status:"metadata",raw:"test"}]}),v2.id);
 await send(user,delivery,{action:"draft"},"POST",409);
 db.prepare("UPDATE citations SET payload=? WHERE id=?").run(refs.payload,v2.id);
 await send(user,delivery,{action:"send"},"POST",503);
 const eml=await send(user,delivery,{action:"draft",to:"wrong@example.invalid"});
 assert.match(eml.toString(),/To: xu\.chen@ruc\.edu\.cn/);
 assert(!eml.toString().includes("wrong@example.invalid"));
 assert.equal(eml.toString().match(/Content-Type: application\/pdf/g)?.length,2);
 assert.equal(eml.toString().match(/JVBERi0/g)?.length,2);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM teacher_mail").get().n,0);
 if(process.env.PL_LAB_BROWSER)writeFileSync("work/materials.eml",eml);
 console.log("PASS signature, static code scan, risk and citation gating, two PDF attachments and fixed teacher");
 const accepted=await send(teacher,"lab?admin=1&id="+v2.id,approve);
 assert.equal(accepted.versions.length,2);assert.equal(accepted.history[0].decision,"同意投稿");
 assert.deepEqual((await send(user,"papers")).map(x=>x.decision),["同意投稿","退回修改"]);
 assert.equal((await send(teacher,"admin")).papers.length,2);
 assert.deepEqual(await send(user,key+"&zip"),a);
 assert.deepEqual(await send(other,"papers"),[]);
 const cancelToken=randomUUID();
 const running=await send(other,"papers?ticket="+cancelToken,draft(a,"","CASECANCEL"));
 await send(user,"activity?id="+running.id,{},"POST",404);
 const stop=await send(other,"activity?ticket="+cancelToken,{});
 assert.equal(stop.state,"cancelled");
 const cancelled=await send(other,"papers?id="+running.id);
 assert.equal(cancelled.report.cost.nanoUsd,1600000);
 const mine=await send(user,"papers?costs=1&admin=1");
 assert.equal(mine.costs.days.reduce((s,d)=>s+d.nanoUsd,0),333600000);
 assert(mine.papers.every(p=>p.nanoUsd===166800000));
 assert.equal((await send(teacher,"admin")).costs.days.reduce((s,d)=>s+d.nanoUsd,0),335200000);
 assert.equal(cancelled.state,"cancelled");assert(cancelled.report.events.at(-1).text.includes("已取消"));
 await send(teacher,"lab?admin=1&id="+running.id,approve,"POST",409);
 const early=randomUUID();
 assert.equal((await send(other,"activity?ticket="+early,{})).state,"cancelled");
 await send(other,"papers?ticket="+early,draft(b,"","CASEQUEUED"),"POST",409);
 console.log("PASS ticket isolation, cancellation before upload and during AI review, archive and approval");
 console.log("PASS 2 versions, ZIP validation, 336+91 checks, code access, student separation, feedback and approval");
 if(process.env.PL_LAB_BROWSER)await (await import(resolve(process.env.PL_LAB_BROWSER))).default({teacher,user,other,v2,port,a,origin});
}finally{
 db.close();const quit=once(child,"exit");child.kill();await quit;rmSync(root,{recursive:true,force:true});
}
