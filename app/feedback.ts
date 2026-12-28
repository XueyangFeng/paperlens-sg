export type Verdict="correct"|"false_positive";
export type Feedback={verdict:Verdict,reason:string,stamp:number};
export const feedbackLimit=500;
export const citationRisk=(code:string)=>["J09","J10","J11"].includes(code);

// Only labels from this vocabulary can enter cross-account review instructions.
const topics:[RegExp,string][]=[
 [/换行|跨行|断行|截断|断开|line break/i,"跨行拼接"],
 [/加权|等权|分母|汇总|多轮|多次|宏平均|平均值|avg@|weighted/i,"分母与汇总口径"],
 [/基线|消融|别名|baseline|ablation/i,"基线与实验条件"],
 [/参考线|拟合|曲线|观测点/i,"曲线与观测点"],
 [/图标|页面|截图|示意图|流程图|图例|底图|logo/i,"图像用途"],
 [/列错|错列|表头|列序|取错|解析|识别|ocr/i,"表头与提取位置"],
 [/舍入|四舍五入|精度|单位|小数位/i,"单位与精度"],
 [/引文|文献|撤稿|引用|doi/i,"文献版本及标识符"],
 [/定理|证明|假设|概率|下界|上界|不等式/i,"假设与适用范围"],
 [/复算|重算|计算|算错|算术/i,"原始数值复算"],
 [/附录|补充材料|上下文|脚注|已说明/i,"原文上下文"]
];
export const topicOf=(reason:string)=>topics.find(([re])=>re.test(reason))?.[1]||"";
