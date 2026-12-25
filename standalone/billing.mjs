import {db} from "./storage.mjs";

// One Responses request per paper/version. Keep only accounting data after deletion.
// The trigger reserves a row in the same transaction as the paper and submission.
db.exec(`
 CREATE TABLE IF NOT EXISTS api_costs(
  paper TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created INTEGER NOT NULL, model TEXT, input INTEGER, cached INTEGER, writes INTEGER,
  output INTEGER, nanoUsd INTEGER
 );
 CREATE INDEX IF NOT EXISTS costs_by_owner ON api_costs(owner,created);
 CREATE TRIGGER IF NOT EXISTS paper_cost AFTER INSERT ON papers WHEN NEW.job IS NOT NULL
 BEGIN
  INSERT OR IGNORE INTO api_costs(paper,owner,created) VALUES(NEW.id,NEW.owner,NEW.created);
 END;
 INSERT OR IGNORE INTO api_costs(paper,owner,created)
 SELECT id,owner,created FROM papers WHERE job IS NOT NULL;
`);

// Standard, default 30-minute cache writes and soonest background completion.
// https://developers.openai.com/api/docs/models/gpt-6.3-astra
// Integer nano-USD per token. Save the amount once so future rates don't reprice history.
export function estimate(model,usage){
 if(!/^gpt-6\.3-astra(?:-\d{4}-\d{2}-\d{2})?$/.test(model)||!usage)return null;
 const {input_tokens:input,output_tokens:output,input_tokens_details:details}=usage;
 const cached=details?.cached_tokens??0,writes=details?.cache_write_tokens??0;
 if(![input,output,cached,writes].every(n=>Number.isSafeInteger(n)&&n>=0)||cached+writes>input)return null;
 const long=input>272000;
 const nanoUsd=(input-cached-writes)*(long?16000:8000)+cached*(long?800:400)
  +writes*(long?20000:10000)+output*(long?60000:40000);
 return Number.isSafeInteger(nanoUsd)?{input,cached,writes,output,nanoUsd}:null;
}

// A stream can finish before the paper insert, or be replayed alongside polling.
const save=db.prepare(`INSERT INTO api_costs(paper,owner,created,model,input,cached,writes,output,nanoUsd)
 VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(paper) DO UPDATE SET model=excluded.model,
 input=excluded.input,cached=excluded.cached,writes=excluded.writes,output=excluded.output,nanoUsd=excluded.nanoUsd
 WHERE api_costs.owner=excluded.owner AND api_costs.nanoUsd IS NULL`);
export function recordCost(id,owner,created,model,usage){
 const c=estimate(model,usage);
 if(c)save.run(id,owner,created,model,c.input,c.cached,c.writes,c.output,c.nanoUsd);
}
const read=db.prepare('SELECT input,cached,writes,output,nanoUsd FROM api_costs WHERE paper=? AND owner=?');
export function paperCost(id,owner){
 return read.get(id,owner);
}

// Days are based on submission time in Shanghai (UTC+8), including deleted papers.
export function costs(owner){
 const sql=`SELECT c.owner,date(c.created/1000,'unixepoch','+8 hours') AS day,
  coalesce(sum(c.nanoUsd),0) AS nanoUsd,count(c.nanoUsd) AS priced,
  sum(CASE WHEN c.nanoUsd IS NULL AND p.state='pending' THEN 1 ELSE 0 END) AS pending,
  sum(CASE WHEN c.nanoUsd IS NULL AND coalesce(p.state,'')!='pending' THEN 1 ELSE 0 END) AS missing
  FROM api_costs c LEFT JOIN papers p ON p.id=c.paper
  ${owner?"WHERE c.owner=?":""} GROUP BY c.owner,day ORDER BY day DESC`;
 const stmt=db.prepare(sql);
 return {today:new Date(Date.now()+8*3600000).toISOString().slice(0,10),days:owner?stmt.all(owner):stmt.all()};
}
