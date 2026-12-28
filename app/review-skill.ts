import {z} from "zod";
import type {Report} from "./checks";
import {highGuide} from "./high-risk";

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
const curveCodes=["E01","E02","E03"];
export const caseCodes=[...Object.keys(cases),...curveCodes];
export const reviewSkill=[
 "高风险分型。"+highGuide,
 "先核实论文把图表称作什么，追踪原始日志、绘图脚本、列名、图注与结论之间的对应关系。coreLink 必须写出可定位的核心主张、直接依赖的证据，及移除或更正后哪项结论失去支持或逆转。不能建立这种关系则留空。不得凭提到种子、占位符或某个错误自动升级。",
 "pattern 只描述有证据支持的情形。系统性构造或操纵须有可复算的规律、独立来源佐证，并排除常见解释。核实多组基线同幅变化的口径、版本及单位，检查改动是否改变比较结论。多个异常都有利于作者也不能单独作为依据。只有达到疑似编造、篡改或不当挪用的证据要求，且核心结论受影响时才作此类优先复核。",
 "E01–E03、E11–E12 核对生成器、种子、偏移、变换、有效点数和误差。举例，seed=42 能重建声称实测的 100 点，须核对未参与拟合的留出点、其他种子对照及源文件。严禁把前段相关改写成整段重建，或声称做过并未执行的比较。正常设种子、模拟研究、示意图、共享初始化、参考线均需区分。检查误传整张草稿图、绘图脚本误读占位文件、列映射和复制粘贴错误。数列来源与作者是否知情分别处理，禁止猜测动机。",
 "若已核实核心结论依赖误用材料，pattern 选占位图充当实测、模拟数据充当实测或关键列错用，category 选报告或制图错误，priority 必须为优先复核。即使是粗心、误导入文件、尚未查明作者动机也不降级。corroboration 写明核实错误来源的独立记录和位置，alternative 写已排查的其他解释。另有独立证据达到上条系统性操纵标准时才选系统性构造或操纵。",
 "其余 pattern 选其他。单点录入偏差、舍入或分母差异先复算，比较修正前后的总分、排名与结论。局部笔误不据此推断人为操纵，单点错误若确实逆转核心结论仍按严重数据或方法错误优先复核。明确披露且结论限于模拟范围的实验、纯示意图不因使用随机数而报错。只有疑问或缺少材料时保留待核查项，禁止编造证据或认定造假。",
 "易误报案例复核。以下仅说明核验方法，结论须由本稿证据支持。",
 ...Object.entries(cases).map(([code,text])=>code+" "+text),
 "E01、E02、E03 仅在明确标注模拟或示意，且结论限于该用途时才能排除。reason 需指明图号或页码、原文披露和结论适用范围。只说用了随机种子、作者可能粗心或演示数据未替换都不构成排除依据。",
 "程序候选按 id、code、位置、摘录提供。逐条对照原稿。仅限 "+caseCodes.join("、")+"，只有该项未见异常且原文明确排除某条候选时，才将其 id、check（检查编号）和包含原稿位置及排除依据的 reason 写入 exclusions。每条只写一次。没有则返回空数组。猜测、材料不足、仅有历史反馈或未核对原稿均不得排除。"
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
  if(curveCodes.includes(k)){
   const why=decision.reason;
   if(!/(图\s*\d|\d\s*页|Fig\.?\s*\d)/i.test(why)||!/(模拟|仿真|合成|示意)/.test(why)||
      !/(仅用于|仅限|不用于|未用于|未作为|不作为)/.test(why)||/(可能|疑似|无法|尚未|不确定)/.test(why)||
      r.findings.some(x=>x.where===f.where&&x.pattern&&x.pattern!=="其他"&&x.coreLink))return true;
  }
  (r.excluded??=[]).push({...f,reason:decision.reason});
  return false;
 });
}
