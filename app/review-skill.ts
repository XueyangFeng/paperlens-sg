import {z} from "zod";
import type {Report} from "./checks";

// Only these context-sensitive matches can be set aside by a full-paper review.
const cases={
 A01:"先按表头对齐总分列与分项列。Avg@3 可能指三次运行的平均。按任务数加权与按站点等权不同。只在原文明确给出汇总口径后复算，不能用猜出的权重消除矛盾。",
 B01:"对齐方法、别名、表头和实验条件。主表与消融表为方便比较再次列出同一基线可以合理。声称独立的两种方法数值相同仍需复核。",
 D01:"先确认单次、等权、整数得分和该行实际分母。总任务数未必是过滤后的有效分母。多轮均值、分站宏平均不能直接套用单次整数约束。未知时写证据不足，不能据猜测升为高风险或排除已证实的冲突。",
 E04:"将绘图路径对应到图例和观测点。共同参考线或同一拟合函数可以同形，不能仅凭相关系数判断实测数据被复用。",
 F01:"区分图标、共享导航步骤与独立实验证据。流程图复用同一界面有可能合理。另核实相同底图是否被标成不同结果。",
 J03:"先跨行还原完整 DOI。相同注册前缀或路径前缀不能证明文献相同。完整标识符重复时核对条目。",
 J04:"先检查下一行有无后缀，勿拼接下一条书目。区分换行、确实缺失与在线核验失败。"
};
export const caseCodes=Object.keys(cases);
export const reviewSkill=[
 "易误报案例复核。以下仅说明核验方法，结论须由本稿证据支持。",
 ...Object.entries(cases).map(([code,text])=>code+" "+text),
 "程序候选按 id、code、位置、摘录提供。逐条对照原稿。仅限上述编号，只有该项未见异常且原文明确排除某条候选时，才将其 id、check（检查编号）和包含原稿位置及排除依据的 reason 写入 exclusions。每条只写一次。没有则返回空数组。猜测、材料不足、仅有历史反馈或未核对原稿均不得排除。"
].join("\n");
const maxCandidates=40;
export function candidates(r:Report){
 return r.findings.slice(0,maxCandidates).map((f,id)=>({id,code:f.code,位置:f.where,摘录:f.evidence.slice(0,180)}));
}

const exclusions=z.array(z.object({
 id:z.number().int().nonnegative().lt(maxCandidates),check:z.string(),reason:z.string().trim().min(8).max(700)
})).max(maxCandidates);

// Called only after the final checklist (and any joint review) has passed validation.
// Never infer a dismissal from a missing issue, free-form prose or a vote.
export function reconcile(r:Report,raw:unknown){
 const parsed=exclusions.safeParse(raw);
 if(!parsed.success||!parsed.data.length||r.missing?.length)return;
 const decisions=new Map(parsed.data.map(x=>[x.id,x]));
 if(decisions.size!==parsed.data.length)return;
 r.findings=r.findings.filter((f,id)=>{
  const decision=decisions.get(id),k=f.code;
  if(!decision||decision.check!==k||!caseCodes.includes(k)||f.category||!r.ran.includes(k)||
     !r.processed?.includes(k)||!r.reviewed?.includes(k)||r.unknown?.includes(k)||r.na?.includes(k)||
     r.limited?.includes(k)||r.findings.some(x=>x.code===k&&x.category))return true;
  (r.excluded??=[]).push({...f,reason:decision.reason});
  return false;
 });
}
