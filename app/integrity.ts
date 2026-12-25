import {audit} from "./audit";
import type {Report} from "./checks";
import type {Citations} from "./citation-report";

export const teacher="xu.chen@ruc.edu.cn";
export const pledgeVersion="1";
export const pledgeTerms=[
 "本人对本次提交的论文和相关材料负责，如实报告研究过程与结果，不编造、篡改数据或选择性隐瞒影响结论的结果。",
 "本人已核对引用、图表和代码来源，按要求注明他人贡献与人工智能工具的使用情况，并已取得提交相关材料所需的授权。",
 "本人将妥善保存原始记录、数据和代码，配合复核。如发现错误，将及时向老师说明并更正。"
];
export type Pledge={signer:string,email:string,signedAt:number,version:string,terms:string[],paperHash:string};
export function reviewRows(r:Report,pending:boolean){
 return audit(r,pending).map(x=>{
  const status=x.status==="未发现问题"?"没问题":x.hits.length||x.status==="审阅中"?x.status:"不适用";
  const reason=status!=="不适用"?"":x.status==="不适用"?"本文不涉及这项检查":x.status.includes("重检")?"没有取得完整的检查记录":"现有材料无法判断";
  const note=[reason,...x.other.map(f=>f.evidence),x.note].filter(Boolean).join("。").replaceAll("。。","。");
  return {...x,status,note,reason};
 });
}
// Both the report UI and the server use the same final, citation-augmented rows.
export function postingIssue(r:Report,rows:ReturnType<typeof reviewRows>,state:string,c?:Citations){
 if(!r.pledge)return "这份报告没有签署记录，请重新签署并检测。";
 if(state==="pending")return "正在检测论文，完成后将自动核对投稿条件。";
 if(state!=="done"||!r.processed||r.missing?.length||rows.some(x=>!x.resolved))return "论文检测未完成，请重新检测。";
 if(!c||c.state==="running")return "正在等待参考文献核验结果。";
 if(c.state!=="done"||c.rows.some(x=>!x.status))return "参考文献核验未完成，请重新核验。";
 if(rows.some(x=>x.hits.length))return "报告仍有风险项，请修改论文并重新检测。";
 return "";
}
