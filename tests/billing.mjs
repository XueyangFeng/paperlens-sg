import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";

const root=mkdtempSync(join(tmpdir(),"paperlens-billing-"));
process.env.PAPERLENS_DATA=root;
delete process.env.CREDENTIALS_DIRECTORY;
const {db}=await import("../standalone/storage.mjs");
try{
 const before=Date.parse("2026-11-30T15:59:59.999Z"),after=before+1;
 db.prepare("INSERT INTO users VALUES(?,?,?,?,?,NULL)").run("user","u@example.invalid","fake","user",before);
 const insert=db.prepare("INSERT INTO papers VALUES(?,'user','paper',?,'GPT',?,0,'job','txt')");
 insert.run("old",before,"done");
 const {estimate,costs,paperCost,recordCost}=await import("../standalone/billing.mjs");
 const model="gpt-6.3-astra";
 const usage={input_tokens:272000,output_tokens:200,input_tokens_details:{cached_tokens:1000,cache_write_tokens:2000}};
 assert.equal(estimate(model,usage).nanoUsd,269000*8000+1000*400+2000*10000+200*40000);
 assert.equal(estimate(model+"-2026-12-01",{...usage,input_tokens:272001}).nanoUsd,269001*16000+1000*800+2000*20000+200*60000);
 assert.equal(estimate("other-model",usage),null);
 for(const invalid of [null,{}, {...usage,input_tokens:2500},{...usage,output_tokens:-1},{...usage,output_tokens:0.1}]){
  assert.equal(estimate(model,invalid),null);
 }
 assert.equal(paperCost("old","user").nanoUsd,null);
 insert.run("live",after,"pending");
 assert.deepEqual(costs("user").days.map(r=>[r.day,r.missing,r.pending]),[["2026-12-01",0,1],["2026-11-30",1,0]]);
 // Terminal SSE before paper insert, then the same request found via polling.
 recordCost("early","user",before,model,usage);
 insert.run("early",before,"failed");
 recordCost("early","user",before,model,{input_tokens:0,output_tokens:0});
 assert.equal(paperCost("early","user").nanoUsd,estimate(model,usage).nanoUsd);
 assert.equal(paperCost("early","other"),undefined);
 recordCost("live","user",after,model,{input_tokens:0,output_tokens:0});
 db.exec("DELETE FROM papers");
 assert.deepEqual(costs("user").days.map(r=>[r.day,r.priced,r.missing,r.pending,r.nanoUsd]),[
  ["2026-12-01",1,0,0,0],["2026-11-30",1,1,0,estimate(model,usage).nanoUsd]
 ]);
 console.log("PASS Shanghai month boundary, long context, cache rates, missing usage, deduplication and deletion");
}finally{db.close();rmSync(root,{recursive:true,force:true})}
