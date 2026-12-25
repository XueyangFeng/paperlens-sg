import {readFileSync,existsSync} from "node:fs";
import {join} from "node:path";
import mailer from "nodemailer";
import {z} from "zod";
import {db,env} from "./storage.mjs";
import {hash} from "./code-scan.mjs";
import {getCitations} from "./citation-jobs.mjs";
import {teacher,pledgeVersion,pledgeTerms,postingIssue,reviewRows} from "../app/integrity.ts";
import {withCitations} from "../app/citation-report.ts";
import {reportData} from "../app/report-data.ts";
import {renderPDF} from "../app/pdf-render.ts";
import font from "@fontsource/noto-sans-sc/files/noto-sans-sc-chinese-simplified-400-normal.woff";

const signature=z.object({accepted:z.literal(true),version:z.literal(pledgeVersion),
 signer:z.string().trim().min(1).max(60).regex(/^[\p{L}\p{M}·. '’-]+$/u).regex(/\p{L}/u)});
export async function sign(data,user,file){
 const result=signature.safeParse(data);
 if(!result.success||!(file instanceof Blob))return null;
 return {signer:result.data.signer,version:pledgeVersion,email:user.email,signedAt:Date.now(),
  paperHash:hash(Buffer.from(await file.arrayBuffer())),terms:pledgeTerms};
}

db.exec("CREATE TABLE IF NOT EXISTS teacher_mail(paper TEXT PRIMARY KEY REFERENCES papers(id) ON DELETE CASCADE,sentAt INTEGER NOT NULL)");
const {SMTP_HOST:host,SMTP_USER:user,SMTP_FROM:from=user,CREDENTIALS_DIRECTORY:dir}=process.env;
const port=Number(process.env.SMTP_PORT||465);
const pass=dir&&existsSync(join(dir,"smtp"))?readFileSync(join(dir,"smtp"),"utf8").trim():process.env.SMTP_PASSWORD;
const smtp=host&&user&&pass&&z.string().email().safeParse(from).success?mailer.createTransport({
 host,port,secure:port===465,requireTLS:true,auth:{user,pass},connectionTimeout:12000,greetingTimeout:12000,socketTimeout:30000
}):null;
const draft=mailer.createTransport({streamTransport:true,buffer:true,newline:"windows"});
const sent=db.prepare("SELECT sentAt FROM teacher_mail WHERE paper=?");
export const delivery=id=>({configured:!!smtp,sentAt:sent.get(id)?.sentAt});
const date=t=>new Date(t).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai",hour12:false})+" 北京时间";
const sending=new Set();
export const inDelivery=id=>sending.has(id);

// Re-read the stored, server-generated report. Never accept a recipient, attachment,
// signature timestamp, or risk summary from the sending client.
export async function eligibility(id){
 const row=db.prepare("SELECT state,job FROM papers WHERE id=?").get(id);
 if(row?.state!=="done"||!row.job)return {issue:"论文检测尚未通过。"};
 const source=await env.BUCKET.get(id+"/complete");
 if(!source)return {issue:"无法读取完整报告。"};
 const original=await source.json(),refs=getCitations(id);
 const report=withCitations(original,refs),rows=reviewRows(report,false);
 const issue=postingIssue(report,rows,row.state,refs);
 return {issue,report,rows,refs};
}
async function attachments(id,{report,rows,refs}){
 const p=report.pledge;
 const commitment={documentTitle:"学生科研诚信承诺书",report,meta:"检测编号 "+id,counts:[],
  summary:"本人就本次提交的论文郑重承诺",
  blocks:[...p.terms.map((text,i)=>({text:(i+1)+"．"+text})),
   {kind:"section",text:"签署信息"},{text:"学生签名（本人键入）　"+p.signer},
   {text:"登录账户　"+p.email},{text:"签署时间　"+date(p.signedAt)},
   {kind:"note",text:"承诺书版本 "+p.version+"　原稿 SHA-256 "+p.paperHash}]};
 const data=reportData(report,rows,false,"全文复核 "+rows.length+" / "+rows.length+" 项",refs);
 data.blocks.unshift({kind:"note",text:"签署人 "+p.signer+"　检测编号 "+id+"　原稿 SHA-256 "+p.paperHash});
 const files=[];
 for(const [filename,doc] of [["学生科研诚信承诺书.pdf",commitment],["论文检测报告.pdf",data]]){
  const content=Buffer.from(await renderPDF(doc,font.slice().buffer));
  files.push({filename,content,contentType:"application/pdf"});
 }
 return files;
}
export async function sendMaterials(id,uid,asDraft,fail,json){
 if(!db.prepare("SELECT 1 FROM papers WHERE id=? AND owner=?").get(id,uid))return fail("未找到论文",404);
 if(sending.has(id))return fail("正在准备材料，请勿重复操作。",409);
 if(!asDraft&&sent.get(id))return json(sent.get(id));
 sending.add(id);
 try{
  const result=await eligibility(id);
  if(result.issue)return fail(result.issue,409);
  if(!asDraft&&!smtp)return fail("站点尚未配置发信邮箱，请下载带附件的邮件草稿。",503);
  const {report}=result;
  const files=await attachments(id,result);
  const message={
   from:asDraft?report.pledge.email:from,to:teacher,replyTo:report.pledge.email,
   subject:("投稿前核验 · "+report.pledge.signer+" · "+report.title).replace(/[\r\n]+/g," "),
   text:"老师您好，\n\n附件为《"+report.title+"》的学生科研诚信承诺书和论文检测报告。本次检测的高、中、低风险项均为零，请您审阅。\n\n"+report.pledge.signer+"\n检测编号 "+id,
   attachments:files,disableFileAccess:true,disableUrlAccess:true
  };
  if(asDraft){
   const out=await draft.sendMail({...message,headers:{"X-Unsent":"1"}});
   return new Response(out.message,{headers:{"Content-Type":"message/rfc822","Content-Disposition":'attachment; filename="PaperLens.eml"'}});
  }
  const out=await smtp.sendMail(message);
  if(!out.accepted?.includes(teacher))return fail("邮件服务器未接受邮件，请稍后再试。",502);
  db.prepare("INSERT INTO teacher_mail VALUES(?,?)").run(id,Date.now());
  return json(sent.get(id));
 }catch(e){
  console.error("submission mail",e.name,e.code||"");
  return fail("未能确认邮件处理结果，请核对发送状态或下载邮件草稿。",502);
 }finally{sending.delete(id)}
}
