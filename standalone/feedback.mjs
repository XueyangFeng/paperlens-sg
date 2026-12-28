import {z} from "zod";
import {checks} from "../app/checks.ts";
import {feedbackLimit,topicOf,citationRisk} from "../app/feedback.ts";
import {withCitations} from "../app/citation-report.ts";
import {reviewRows} from "../app/integrity.ts";
import {getCitations} from "./citation-jobs.mjs";
import {db,env} from "./storage.mjs";

db.exec("CREATE TABLE IF NOT EXISTS risk_feedback("+
 "paper TEXT NOT NULL REFERENCES papers(id) ON DELETE CASCADE,code TEXT NOT NULL,"+
 "verdict TEXT NOT NULL CHECK(verdict IN ('correct','false_positive')),reason TEXT NOT NULL,"+
 "topic TEXT NOT NULL,stamp INTEGER NOT NULL,updated INTEGER NOT NULL,PRIMARY KEY(paper,code))");
const input=z.object({
 code:z.string().regex(/^[A-X]\d{2}$/),verdict:z.enum(["correct","false_positive"]),
 reason:z.string().trim().min(1).max(feedbackLimit),stamp:z.number().int().nonnegative().default(0)
}).strict();
const save=db.prepare("INSERT INTO risk_feedback(paper,code,verdict,reason,topic,stamp,updated) VALUES(?,?,?,?,?,?,?) "+
 "ON CONFLICT(paper,code) DO UPDATE SET verdict=excluded.verdict,reason=excluded.reason,topic=excluded.topic,stamp=excluded.stamp,updated=excluded.updated");

export async function feedbackRequest({id,user,method,url,raw,fail,json}){
 const paper=db.prepare("SELECT state,job FROM papers WHERE id=? AND owner=?").get(id||"",user.id);
 if(!paper)return fail("未找到论文",404);
 if(method==="GET"){
  const rows=db.prepare("SELECT code,verdict,reason,stamp FROM risk_feedback WHERE paper=?").all(id);
  return json(Object.fromEntries(rows.map(({code,...value})=>[code,value])));
 }
 if(method==="DELETE"){
  db.prepare("DELETE FROM risk_feedback WHERE paper=? AND code=?").run(id,url.searchParams.get("code")||"");
  return json({ok:true});
 }
 if(method!=="POST")return fail("无效请求",405);
 if(paper.state!=="done")return fail("请在检测完成后反馈。",409);
 let data;
 try{data=JSON.parse(raw.toString())}catch{return fail("反馈格式不正确。")}
 const parsed=input.safeParse(data);
 if(!parsed.success)return fail("请选择判断，并填写 1 至 "+feedbackLimit+" 字的说明。");
 const {code,verdict,reason,stamp}=parsed.data;
 const report=await (await env.BUCKET.get(id+(paper.job?"/complete":"/report")))?.json();
 if(!report||!db.prepare("SELECT 1 FROM papers WHERE id=? AND owner=?").get(id,user.id))return fail("未找到报告",404);
 const citations=citationRisk(code)?getCitations(id):undefined;
 if(citations?.state==="running"||stamp!==(citations?.stamp||0))return fail("引用核验结果正在更新，请刷新后重试。",409);
 const row=reviewRows(withCitations(report,citations),false).find(x=>x.code===code);
 if(!row?.hits.length)return fail("该项没有需要反馈的风险。");
 save.run(id,code,verdict,reason,topicOf(reason),stamp,Date.now());
 return json({verdict,reason,stamp});
}

// Use each owner's latest vote per check, even across repeated submissions.
// No paper identifiers, free text, or user identities leave the database.
const summary=db.prepare(
 "WITH votes AS (SELECT code,verdict,topic,ROW_NUMBER() OVER (PARTITION BY p.owner,code ORDER BY updated DESC,paper) AS n "+
 "FROM risk_feedback f JOIN papers p ON p.id=f.paper LEFT JOIN citations c ON c.id=f.paper "+
 "WHERE f.code NOT IN ('J09','J10','J11') OR f.stamp=COALESCE(c.stamp,0)) "+
 "SELECT code,verdict,topic,count(*) AS total FROM votes WHERE n=1 GROUP BY code,verdict,topic ORDER BY total DESC,topic");
const validCodes=new Set(checks.map(c=>c.code));
export function feedbackGuide(){
 const grouped=new Map();
 for(const {code,verdict,topic,total} of summary.all()){
  if(!validCodes.has(code))continue;
  if(!grouped.has(code))grouped.set(code,{correct:0,false_positive:0,topics:new Set()});
  const row=grouped.get(code);
  row[verdict]+=total;
  if(topic)row.topics.add(topic);
 }
 if(!grouped.size)return "";
 const lines=[];
 for(const [code,{correct,false_positive,topics}] of grouped){
  const focus=[...topics].slice(0,2).join("、");
  lines.push(code+" 确认"+correct+" 误报"+false_positive+(focus?" 关注"+focus:""));
 }
 return ["全站历史反馈（按检查项去重统计，每位用户一票）。确认项请复算支持证据，误报项优先排查提取错误与合理解释，有分歧时分别核对。仅提示检查方向，禁止按票数决定结论、降低证据要求或跳过检查。不得在报告中转述反馈。",...lines].join("\n");
}
