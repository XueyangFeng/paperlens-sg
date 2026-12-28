// Start only a temporary local copy of the bundle. No production DB, credentials or upstream traffic.
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,writeFileSync,rmSync,readFileSync,readdirSync} from 'node:fs';
import http from 'node:http';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {setTimeout as sleep} from 'node:timers/promises';
import {pathToFileURL,fileURLToPath} from 'node:url';
const fixture='paperlens-fixture-';
const origin='https://47.237.162.135';
const codes=JSON.parse(readFileSync(new URL('./multiuser-codes.json',import.meta.url),'utf8'));
assert.equal(codes.length,336);
if(process.argv[2]==='--fixture'){
 const root=process.env.PAPERLENS_DATA;
 assert(process.send&&root.startsWith(join(tmpdir(),fixture))&&process.env.CREDENTIALS_DIRECTORY===root);
 assert(!process.env.PAPERLENS_PUBLIC);
 const listen=http.Server.prototype.listen;
 http.Server.prototype.listen=function(port,host){
  assert.equal(host,'127.0.0.1');assert.equal(port,18763);
  // Optional transport for machines where local TCP stalls during concurrent uploads.
  if(process.env.PAPERLENS_TEST_SOCKET==='1'){
   const path=join(root,'http-'+process.pid+'.sock');
   return listen.call(this,path,()=>process.send({port:path}));
  }
  return listen.call(this,0,host,()=>process.send({port:this.address().port}));
 };
 const asItems=marker=>codes.map(code=>marker==='CASEJOB0X'&&code==='A01'?
  {code,status:'异常',basis:marker+' 表 1 明确声明使用等权均值，复算与报告不符。',issues:[{
   category:'报告或制图错误',corroboration:'',where:'表 1',evidence:'三组均值不符',reason:'总分高于最大分',
   alternative:'核查列序',impact:'影响主要结论',advice:'请复算均值',priority:'优先复核'
  }]}:({code,status:'未见异常',issues:[],basis:'合成材料核对 '+marker+' '+code+'，此为隔离并发测试。'}));
 const labChecks=new Map();
 globalThis.fetch=async(url,opts={})=>{
  const path=new URL(url);
  if(path.hostname!=='api.openai.com')return Response.json({}, {status:429});
  if(path.pathname==='/v1/responses'&&opts.method==='POST'){
   const payload=JSON.parse(opts.body), marker=(payload.input[0].content[1]?.type==='input_file'?Buffer.from(payload.input[0].content[1].file_data.split(',')[1],'base64').subarray(0,100).toString():payload.input[0].content[0].text).match(/CASE[A-Z0-9]+/)?.[0];
   assert(marker);await sleep(150);
   if(marker==='CASEGUIDE'){
    assert(payload.instructions.includes('A01 确认0 误报1 关注分母与汇总口径'));
    assert(!opts.body.includes('PRIVATE_NOTE')&&!opts.body.includes('CASEJOB0X')&&!opts.body.includes('fixture0@'));
   }
   if(marker==='CASEWITHDRAWN')assert(!payload.instructions.includes('全站历史反馈'));
   if(marker==='CASEFAIL')return Response.json({}, {status:503});
   const id='job_'+marker;
   const spec=payload.text.format.schema.properties.codeReview;
   if(spec){
    const excerpts=JSON.parse(payload.input[0].content.at(-1).text).源码片段;
    assert(excerpts.length&&spec.items.properties.code.enum.length===80);
    labChecks.set(marker,spec.items.properties.code.enum.map((code,i)=>({code,file:excerpts[0].file,line:i===1?999999:1,status:i===0?'需复核':'未见异常',basis:'只用于模拟送审测试的检查说明'})));
   }
   const events=[{type:'response.created',response:{id}},{type:'response.output_text.delta',delta:JSON.stringify({items:asItems(marker).slice(0,5)})}];
   return new Response(events.map(x=>'data: '+JSON.stringify(x)+'\n\n').join(''),{headers:{'content-type':'text/event-stream'}});
  }
  if(opts.method==='POST'&&path.pathname.endsWith('/cancel'))return Response.json({status:"cancelled",usage:{input_tokens:200,output_tokens:0}});
  if(opts.method!=='GET')return Response.json({});
  const marker=path.pathname.split('_').at(-1);
  process.send({poll:marker});await sleep(80);
  return Response.json({status:'completed',usage:{input_tokens:12000,input_tokens_details:{cached_tokens:2000,cache_write_tokens:3000},output_tokens:2000,output_tokens_details:{reasoning_tokens:1500}},output:[{content:[{type:'output_text',text:JSON.stringify({items:asItems(marker),codeReview:labChecks.get(marker)})}]}]});
 };
 setInterval(()=>process.send({rss:process.memoryUsage.rss()}),100).unref();
 await import(pathToFileURL(process.argv[3]).href);
}else{
 const baseline=process.argv.includes('--baseline'),bundle=resolve(process.env.TEST_BUNDLE||'outputs/sg/server.cjs');
 const base=mkdtempSync(join(tmpdir(),fixture));
 writeFileSync(join(base,'openai'),'fixture-only',{mode:0o600});
 let child,port,db,peak=0,requests=0,failures=0;
 const polls=[],stats={bundle:createHash('sha256').update(readFileSync(bundle)).digest('hex').slice(0,12)};
 const output=(key,value)=>{stats[key]=value;console.log(key,JSON.stringify(value))};
 const clients=[];
 async function stop(){if(child&&child.exitCode===null&&!child.signalCode){const end=once(child,'exit');child.kill();await end}}
 async function boot(){
  await stop();
  child=fork(fileURLToPath(import.meta.url),['--fixture',bundle],{env:{PATH:process.env.PATH,TMPDIR:tmpdir(),PAPERLENS_TEST_SOCKET:process.env.PAPERLENS_TEST_SOCKET,PAPERLENS_DATA:base,CREDENTIALS_DIRECTORY:base},execArgv:['--no-warnings'],silent:false});
  const ready=new Promise((res,rej)=>{
   child.on('message',m=>{if(m.port)res(m.port);if(m.rss)peak=Math.max(peak,m.rss);if(m.poll)polls.push(m.poll)});
   child.once('exit',()=>rej(Error('fixture stopped before ready')));
  });
  port=await ready;
 }
 function httpCall(user,path='session',method='GET',body){
  const start=performance.now();
  return new Promise((ok,bad)=>{
   const headers={origin,host:'47.237.162.135','x-paperlens':'1',cookie:user?.cookie||''};
   if(Buffer.isBuffer(body))headers['content-type']='multipart/form-data; boundary=PLTest';
   else if(body){headers['content-type']='application/json';body=Buffer.from(JSON.stringify(body))}
   if(body)headers['content-length']=body.length;
   const target=typeof port==='string'?{socketPath:port}:{host:'127.0.0.1',port};
   const req=http.request({...target,path:'/api/'+path,method,headers,timeout:45000},res=>{
    const chunks=[];
    res.on('data',chunk=>chunks.push(chunk));res.on('error',bad);
    res.on('end',()=>{
     requests++;if(res.statusCode>=500)failures++;
     const cookie=res.headers['set-cookie']?.[0]?.split(';')[0];
     if(cookie&&user)user.cookie=cookie;
     const raw=Buffer.concat(chunks).toString();
     ok({code:res.statusCode,data:res.headers['content-type']?.includes('json')?JSON.parse(raw):raw,ms:performance.now()-start});
    })
   });
   req.on('timeout',()=>req.destroy(Error('timeout')));req.on('error',bad);req.end(body)
  })
 }
 const bulk=async(n,limit,fn)=>{
  let i=0;const a=Array(n);
  await Promise.all(Array.from({length:limit},async()=>{while(i<n){const next=i++;a[next]=await fn(next)}}));
  return a;
 };
 const metrics=a=>{
  const times=a.map(x=>x.ms).sort((x,y)=>x-y);
  return {codes:a.reduce((s,x)=>{s[x.code]=(s[x.code]||0)+1;return s},{}),p95ms:Math.round(times[Math.ceil(.95*times.length)-1]),maxMs:Math.round(times.at(-1))}
 };
 const upload=(u,marker,size=1024,pdf=false)=>{
  const text=(pdf?'%PDF-1.7\n':'')+'Synthetic '+marker+' experimental results.\nReferences\n[1] A. Smith, An isolated experiment '+marker+', Nature, 2019.';
  const data={main:{text,name:'shared.txt',images:[],curves:[],notes:[]},title:marker,pledge:{signer:"同学甲",accepted:true,version:"1"},ai:true,citations:true};
  const content=Buffer.from('--PLTest\r\nContent-Disposition: form-data; name="file"; filename="shared.'+(pdf?'pdf':'txt')+'"\r\nContent-Type: text/plain\r\n\r\n'+text);
  const end=Buffer.from('\r\n--PLTest\r\nContent-Disposition: form-data; name="data"\r\n\r\n'+JSON.stringify(data)+'\r\n--PLTest--\r\n');
  return httpCall(u,'papers','POST',Buffer.concat([content,Buffer.alloc(size,97),end]));
 };
 const fit=(code,expected)=>assert.equal(code,expected);
 try{
  await boot();
  db=new DatabaseSync(join(base,'store.sqlite'));db.exec('PRAGMA busy_timeout=5000;PRAGMA foreign_keys=ON');
  const users=Array.from({length:12},(_,i)=>({email:'qa'+i+'@example.invalid',password:randomBytes(18).toString('hex')+'Z9',accepted:true}));
  const regs=await bulk(users.length,12,i=>httpCall(users[i],'register','POST',{...users[i],role:'admin'}));
  output('registerSameIP',metrics(regs));
  const good=users.filter((x,i)=>regs[i].code===200);
  assert(good.length>=2);assert(regs.filter(x=>x.code===200).every(x=>x.data.user.role==='user'));
  await boot();
  const logs=await bulk(good.length*2,12,i=>httpCall({},'login','POST',good[i%good.length]));
  output('loginSameIP',metrics(logs));
  if(!baseline)assert(regs.concat(logs).every(x=>x.code===200));
  await boot();
  const acct=good[0],second={};
  fit((await httpCall(second,'login','POST',acct)).code,200);
  fit((await httpCall({},'register','POST',{...acct,email:acct.email.toUpperCase()})).code,409);
  const updated={...acct,password:'Replace'+randomBytes(16).toString('hex')+'2'};
  fit((await httpCall(acct,'password','POST',{password:acct.password,next:updated.password})).code,200);
  fit((await httpCall(second,'papers')).code,401);
  fit((await httpCall({},'login','POST',good[0])).code,401);
  fit((await httpCall(acct,'logout','POST')).code,200);
  fit((await httpCall(acct,'papers')).code,401);
  fit((await httpCall(acct,'login','POST',updated)).code,200);
  const expiring=good[1];
  db.prepare("UPDATE sessions SET expires=0 WHERE uid IN(SELECT id FROM users WHERE email=?)").run(expiring.email);
  fit((await httpCall(expiring,'papers')).code,401);
  output('sessionLifecycle','ok');
  // Pre-provision an isolated read workload separately from the registration benchmark.
  for(let i=0;i<=100;i++){
   const uid='fixture'+i,token=randomBytes(32).toString('hex'),id=crypto.randomUUID(),marker='CASEUSER'+i+'X';
   db.prepare('INSERT INTO users VALUES(?,?,?,?,?,NULL)').run(uid,uid+'@example.invalid','fixture',i===100?'admin':'user',Date.now());
   db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(createHash('sha256').update(token).digest('hex'),uid,Date.now()+3600000);
   clients.push({uid,id,marker,cookie:'__Host-paperlens='+token});if(i===100)break;
   db.prepare("INSERT INTO papers VALUES(?,?,?,?,'fixture','done',0,NULL,'txt')").run(id,uid,marker,Date.now());
   const report={title:marker,findings:[],basis:Object.fromEntries(codes.map(k=>[k,marker+' 第12页实验指标核对完毕，文字和表格均一致。'])),comparison:{charts:[{label:marker,src:'data:image/jpeg;base64,'+Buffer.from(marker).toString('base64')}]}};
   writeFileSync(join(base,'objects',id+'_report'),JSON.stringify(report));writeFileSync(join(base,'objects',id+'_source'),marker);
   db.prepare("INSERT INTO citations VALUES(?,?,'done',?)").run(id,Date.now(),JSON.stringify({rows:[{title:marker}],warnings:[]}));
  }
  const admin=clients[100];
  await boot();
  const apiTypes=[['papers?id=', 'GET',''],['papers?id=','GET','&admin=1&source=1'],['papers?id=','GET','&figure=0'],['citations?id=','GET','&admin=1'],['citations?id=','POST',''],['papers?id=','DELETE',''],['papers?id=','POST','']];
  const denied=await bulk(700,36,async i=>{
   const n=i%100,u=clients[n],v=clients[(n+1)%100],[path,m,extra]=apiTypes[Math.floor(i/100)];
   const x=await httpCall(u,path+v.id+extra,m);
   assert([404,429].includes(x.code));assert(!JSON.stringify(x.data).includes(v.marker));return x;
  });
  output('crossUser',metrics(denied));
  if(!baseline)assert(denied.every(x=>x.code===404));
  await boot();
  fit((await httpCall(null,'papers')).code,401);
  fit((await httpCall(clients[0],'admin')).code,403);
  // The admin fixture owns no papers, even though the admin panel lists all 100.
  const personal=await httpCall(admin,'papers');fit(personal.code,200);
  assert.deepEqual(personal.data,[]);
  const panel=await httpCall(admin,'admin');fit(panel.code,200);
  assert.equal(panel.data.papers.length,100);
  assert(panel.data.users.every(x=>!x.hash&&!x.password&&!x.token));
  for(const v of clients.slice(0,10)){
   for(const query of ['papers?id='+v.id+'&admin=1','papers?id='+v.id+'&source=1&admin=1','citations?id='+v.id+'&admin=1']){
    const x=await httpCall(admin,query);fit(x.code,200);assert(JSON.stringify(x.data).includes(v.marker));
   }
  }
  output('admin','ok');
  await boot();
  const rounds=baseline?8:50;
  const started=performance.now();
  const reads=await bulk(100*rounds,100,async i=>{
   const u=clients[i%100],kind=Math.floor(i/100)%6;
   const x=await httpCall(u,['papers','papers?id='+u.id,'papers?id='+u.id+'&source=1','citations?id='+u.id,'papers?id='+u.id+'&figure=0','session'][kind]);
   if(x.code!==429){
    fit(x.code,200);
    const token=kind===5?u.uid+'@example.invalid':u.marker;
    assert(JSON.stringify(x.data).includes(token));if(kind===0)assert.equal(x.data.length,1);
   }
   return x
  });
  output('sameIPReads',{...metrics(reads),elapsedMs:Math.round(performance.now()-started)});
  await boot();
  const race=await Promise.all([1,2,3].map(n=>upload(clients[0],'CASERACE'+n)));
  output('threeSimultaneousUploads',metrics(race));
  const chargeN=uid=>db.prepare('SELECT count(*) AS n FROM charges WHERE uid=?').get(uid).n;
  const invalid=await upload(clients[1],'CASEFAIL');fit(invalid.code,502);
  output('charges',{race:chargeN(clients[0].uid),upstreamRejected:chargeN(clients[1].uid)});
  if(!baseline){
   assert(reads.every(x=>x.code===200));
   assert.equal(race.filter(x=>x.code===200).length,2);assert.equal(chargeN(clients[0].uid),2);assert.equal(chargeN(clients[1].uid),0)
  }
  for(const x of race.filter(x=>x.code===200))fit((await httpCall(clients[0],'papers?id='+x.data.id,'DELETE')).code,200);
  db.exec('DELETE FROM charges');
  const jobs=await bulk(30,baseline?4:15,i=>upload(clients[i],'CASEJOB'+i+'X',i%4===0?1024*1024:1024));
  output('submissions',metrics(jobs));
  assert(jobs.every(x=>x.code===200));
  assert.equal(new Set(jobs.map(x=>x.data.id)).size,30);
  fit((await upload(clients[40],'CASEOVER')).code,429);
  for(const [i,x] of jobs.entries()){
   const v=await httpCall(clients[i],'papers?id='+x.data.id);
   assert.equal(v.data.report.processed.length,5);assert(v.data.report.basis.A01.includes('CASEJOB'+i+'X'));
  }
  if(!baseline)fit((await httpCall(clients[0],'feedback?id='+jobs[0].data.id,'POST',{code:'A01',verdict:'correct',reason:'确认高风险'})).code,409);
  await boot();
  const completed=await bulk(90,45,async j=>{
   const i=j%30,v=await httpCall(clients[i],'papers?id='+jobs[i].data.id,'POST');
   fit(v.code,200);assert.equal(v.data.state,'done');assert.equal(v.data.report.processed.length,336);
   assert(v.data.report.basis.A01.includes('CASEJOB'+i+'X'));return v;
  });
  output('afterRestart',{...metrics(completed),modelPolls:polls.length});assert.equal(polls.length,30);
  const totals=async user=>(await httpCall(user,'papers?costs=1&admin=1')).data.costs.days.reduce((n,d)=>n+d.nanoUsd,0);
  assert.equal(await totals(clients[1]),166800000);
  assert.equal(await totals(admin),0);
  const all=(await httpCall(admin,'admin')).data;
  assert.equal(all.costs.days.reduce((n,d)=>n+d.nanoUsd,0),30*166800000+2*1600000);
  assert.equal(all.papers.find(p=>p.id===jobs[1].data.id).nanoUsd,166800000);
  if(!baseline){
   const id=jobs[0].data.id,path='feedback?id='+id,owner=clients[0];
   const entry={code:'A01',verdict:'correct',reason:'表 1 核算结果确实不符'};
   fit((await httpCall(null,path)).code,401);
   for(const other of [clients[1],admin])for(const method of ['POST','GET','DELETE']){
    fit((await httpCall(other,path+'&admin=1&code=A01',method,method==='POST'?entry:undefined)).code,404);
   }
   for(const invalid of [{code:'A02'},{verdict:'skip'},{reason:'   '},{reason:'x'.repeat(501)},{topic:'任意输入'}]){
    fit((await httpCall(owner,path,'POST',{...entry,...invalid})).code,400);
   }
   fit((await httpCall(owner,path,'POST',entry)).code,200);
   const edit={verdict:'false_positive',reason:'任务数加权 PRIVATE_NOTE',stamp:0};
   for(let attempt=0;attempt<2;attempt++)fit((await httpCall(owner,path,'POST',{code:'A01',...edit})).code,200);
   await boot();
   assert.deepEqual((await httpCall(owner,path)).data,{A01:edit});
   const current=(await httpCall(owner,'papers?id='+id)).data.report;
   assert.equal(current.findings[0].priority,'优先复核');assert(!JSON.stringify(current).includes('PRIVATE_NOTE'));
   db.exec('DELETE FROM charges');
   const probe=async marker=>{
    const next=await upload(clients[72],marker);fit(next.code,200);
    fit((await httpCall(clients[72],'papers?id='+next.data.id,'DELETE')).code,200);
   };
   await probe('CASEGUIDE');
   fit((await httpCall(owner,path+'&code=A01','DELETE')).code,200);
   assert.deepEqual((await httpCall(owner,path)).data,{});
   const cite={code:'J09',verdict:'correct',reason:'已核实 DOI 不匹配',stamp:209};
   const citePayload=JSON.stringify({rows:[{n:1,raw:'CASEJOB0X Synthetic reference',status:'doi',reason:'标识符与题名不同'}],warnings:[]});
   db.prepare("UPDATE citations SET stamp=209,state='done',payload=? WHERE id=?").run(citePayload,id);
   fit((await httpCall(owner,path,'POST',cite)).code,200);
   db.prepare("UPDATE citations SET stamp=210 WHERE id=?").run(id);
   fit((await httpCall(owner,path,'POST',cite)).code,409);
   await probe('CASEWITHDRAWN');
   fit((await httpCall(owner,path,'POST',entry)).code,200);
   output('feedback','private explanations, editable, persists across restart, shared hints, withdrawal');
  }
  for(let i=0;i<30;i++){
   const id=jobs[i].data.id,u=clients[i],source=await httpCall(u,'papers?id='+id+'&source=1');
   assert(source.data.startsWith('Synthetic CASEJOB'+i+'X '));
   const x=await httpCall(u,'citations?id='+id);assert.equal(x.data.rows[0].n,1);assert(x.data.rows[0].raw.includes('CASEJOB'+i+'X'));
   fit((await httpCall(u,'papers?id='+id,'DELETE')).code,200);
   fit((await httpCall(u,'citations?id='+id)).code,404);
  }
  assert.equal(readdirSync(join(base,'objects')).length,200);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM citations').get().n,100);
  assert.equal(await totals(clients[1]),166800000);
  if(!baseline)assert.equal(db.prepare('SELECT COUNT(*) AS n FROM risk_feedback').get().n,0);
  output('costs','one charge per job, survives deletion, owner and admin isolated');
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  if(!baseline){
   db.exec('DELETE FROM charges');
   const large=await bulk(8,8,i=>upload(clients[i],'CASEBIG'+i+'X',12*1024*1024,true));
   output('largePDFBodies',metrics(large));
   for(const [i,x] of large.entries()){
    fit(x.code,200);const user=clients[i],path='papers?id='+x.data.id;
    fit((await httpCall(user,path,'POST')).code,200);
    const blob=await httpCall(user,path+'&source=1');
    assert(blob.data.includes('CASEBIG'+i+'X')&&blob.data.length>12*1024*1024);
    fit((await httpCall(user,path,'DELETE')).code,200);
   }
   const mine=clients[0];
   for(let k=0;k<2;k++){
    const x=await upload(mine,'CASEQUOTA'+k);fit(x.code,200);
    fit((await httpCall(mine,'papers?id='+x.data.id,'DELETE')).code,200);
   }
   fit((await upload(mine,'CASEQUOTAOVER')).code,429);
   assert.equal(chargeN(mine.uid),3);
   assert.equal(readdirSync(join(base,'objects')).length,200);
   output('perUserQuota','3 accepted, 4th blocked');
   const invalidBody=await httpCall(mine,'papers','POST',Buffer.from('incomplete'));
   assert.equal(invalidBody.code,400);
   db.exec('DELETE FROM charges');
   const burst=await bulk(32,32,i=>upload(clients[i],'CASERUSH'+i+'X'));
   output('globalQuotaBurst',metrics(burst));
   assert.equal(burst.filter(x=>x.code===200).length,30);
   assert.equal(burst.filter(x=>x.code===429).length,2);
   assert.equal(db.prepare('select count(*) as n from charges').get().n,30);
   await bulk(32,8,async i=>{
    const x=burst[i];
    if(x.code===200)fit((await httpCall(clients[i],'papers?id='+x.data.id,'DELETE')).code,200);
   });
   assert.equal(readdirSync(join(base,'objects')).length,200);
   assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  }
  output('summary',{requests,peakServerMiB:Math.round(peak/1048576),unexpected5xx:failures-1});
  if(!baseline)assert.equal(failures,1);
 }finally{await stop();db?.close();rmSync(base,{recursive:true,force:true})}
}
