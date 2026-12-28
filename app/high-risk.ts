import type {Finding} from "./checks";

// These are properties of the evidence, never a determination of intent.
export const highKinds=["疑似人为构造或操纵","严重数据或方法错误"] as const;
export const patterns=["其他","系统性构造或操纵","占位图充当实测","模拟数据充当实测","关键列错用"] as const;
export type Pattern=typeof patterns[number];
export const highGuide="疑似人为构造或操纵需要系统性证据与独立佐证。严重数据或方法错误包括把占位图、模拟数据当作实测，或用错关键列支撑核心结论。粗心不能降低已证实的影响，分级不判定作者动机。";
const historicalUncertainty=/无独立|未能排除|无法排除|不能排除|无法确认|未确认|缺乏佐证|尚无|仅凭|未核实|需原始|无法核实/;
function uncertain(text:string){
 // An unresolved question of intent is separate from a verified data-source mismatch.
 const factual=text.replace(/(?:无法|不能|难以|尚未|未能)(?:确认|判断|证实|确定|核实|排除)(?:作者)?(?:的)?(?:主观)?(?:动机|意图|是否故意|故意|粗心|疏忽|失误)/g,"");
 return /无独立|未能排除|无法排除|不能排除|无法确认|未确认|缺乏佐证|尚无|未核实|需原始|无法核实|待核实|待确认|证据不足|无法判断|未证实|无法确定|尚未核对|无从判断/.test(factual);
}
const present=(s?:string)=>!!s?.trim();
function corroborated(f:Finding){
 return !!f.corroboration&&f.corroboration.trim().length>=12
  &&(f.pattern===undefined?!historicalUncertainty.test(f.corroboration):!uncertain(f.corroboration))
  &&present(f.reason)&&present(f.impact)&&present(f.alternative);
}
export function substantive(f:Finding){
 if(!["疑似数据编造","疑似数据篡改","疑似不当挪用"].includes(f.category||""))return false;
 if(!corroborated(f))return false;
 return !["L01","L02","L04","D17","G01","G03","G15","A11","Q01","Q03","Q05","Q06","D07"].includes(f.code);
}
function hasCoreLink(f:Finding){
 return !!f.coreLink&&f.coreLink.trim().length>=8&&!uncertain(f.coreLink)
  &&!/(不影响|没有影响|不依赖|未依赖|未用于|并未用于|不涉及|结论不变|纯示意)/.test(f.coreLink)
  &&present(f.where)&&present(f.evidence)&&present(f.impact)&&present(f.reason);
}
export const rank=(f:Finding)=>["优先复核","建议复核","信息提示"].indexOf(f.priority);

// Only apply the new structured checks to records actually reviewed under this rubric.
// Older reports retain their priority and are labelled from their existing evidence.
export function grade(f:Finding){
 const current=f.pattern!==undefined;
 const core=current&&hasCoreLink(f);
 const misuse=core&&["占位图充当实测","模拟数据充当实测","关键列错用"].includes(f.pattern!)
  &&corroborated(f)&&f.category!=="材料不足";
 const systematic=substantive(f)&&(!current||core&&f.pattern==="系统性构造或操纵");
 let priority=f.priority;
 if(misuse)priority="优先复核";
 else if(priority==="优先复核"&&!systematic){
  const capped=!f.category||f.category==="可复现性"||f.category.startsWith("疑似")||f.category==="材料不足";
  if(capped||current&&(!core||f.pattern!=="其他"))priority="建议复核";
 }
 const highKind=priority==="优先复核"?highKinds[systematic?0:1]:undefined;
 return {...f,priority,highKind};
}
