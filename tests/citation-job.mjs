import {strict as assert} from 'node:assert';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
const tmp=mkdtempSync(join(tmpdir(),'pl-biblio-'));
process.env.PAPERLENS_DATA=tmp;
delete process.env.CREDENTIALS_DIRECTORY;
const {db}=await import('../standalone/storage.mjs');
const {getCitations,enqueue}=await import('../standalone/citation-jobs.mjs');
const live=process.argv.includes('--live');
if(!live)globalThis.fetch=async()=>Response.json({}, {status:429});
try{
 db.exec("INSERT INTO users VALUES('a','fixture','-','user',0,null);INSERT INTO papers VALUES('p','a','trial',0,'test','done',0,null,'txt')");
 enqueue('p','References\n[1] V. Mnih, Human-level control through deep reinforcement learning, Nature 518 (7540) (2015) 529–533. doi:10.1038/nature14236\n[2] J. Test, An imaginary clinical comparison of aurora literacy in imaginary learners, Journal of Imaginary Studies, 2018.');
 assert.equal(getCitations('p').state,'running');
 for(let i=0;i<150&&getCitations('p').state==='running';i++)await wait(500);
 const job=getCitations('p');
 assert.equal(job.state,'done');
 assert.equal(job.rows.length,2);
 console.log(job.rows.map(x=>[x.n,x.status,x.reason,x.evidence.filter(e=>!e.error).map(e=>e.source)]));
 if(!live)assert(job.rows.every(x=>x.status==='unknown'));
 db.exec("DELETE FROM papers WHERE id='p'");
 assert.equal(getCitations('p').state,'absent');
}finally{db.close();rmSync(tmp,{recursive:true,force:true})}
