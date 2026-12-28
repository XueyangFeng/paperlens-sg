import type {Finding,Report} from "./checks";

// These cases exercise the same classifier as a saved report. Nothing is written to a paper.
export const scenarios=["实测与脚本冲突","误用占位图","模拟当作实测","仅数值吻合","已披露的模拟"] as const;
export type Scenario=typeof scenarios[number];
const evidence="图 3 的 100 个点与 NumPy RandomState(42) 均匀序列吻合。前 48 点确定比例和偏移，后 52 点逐点验证，1024 号种子对照未通过。";
const curve:Finding={
 code:"E01",where:"第 6 页 · 图 3 及第 4.2 节",category:"报告或制图错误",priority:"优先复核",evidence,
 reason:"正文将该图标为实际训练奖励。",impact:"主要结论缺少实测数据支持。",
 coreLink:"第 4.2 节仅凭图 3 声称训练收敛更快。去掉该图，文中没有其他实测证据支持这一结论。",
 advice:"核对绘图输入和相应实验日志，重新绘图并复核第 4.2 节。"
};
function example(which:Scenario):Finding|undefined{
 switch(which){
  case "实测与脚本冲突":return {...curve,pattern:"系统性构造或操纵",category:"疑似数据编造",
   reason:"图 3 称为实测奖励，绘图脚本却直接把随机序列作为奖励输入。",
   corroboration:"示例绘图脚本第 18 行直接生成纵坐标，逐步日志记录的奖励与图中数据不同。",
   alternative:"已核对脚本版本、列名与图注，排除正常随机初始化、示意用途和误选草稿文件。作者动机仍不明。"};
  case "误用占位图":return {...curve,pattern:"占位图充当实测",
   reason:"排版时误用了草稿占位图，论文却靠这张图证明收敛更快。即使是粗心，核心结论仍缺少支持。",
   corroboration:"示例排版记录显示图 3 链接至草稿文件，正式训练日志未显示更快收敛。",
   alternative:"文件版本记录支持误放整图的解释，排除了正常初始化。"};
  case "模拟当作实测":return {...curve,pattern:"模拟数据充当实测",
   reason:"第 4.2 节用模拟曲线证明实测训练加速，模拟结果无法支持这一主张。",
   corroboration:"示例绘图记录与数据清单均表明图 3 读取了模拟输出，实测日志未用于该图。",
   alternative:"作者可能选错了输入目录。即使是操作失误，结论也需重新验证。"};
  case "仅数值吻合":return {code:"E01",where:curve.where,evidence,priority:"建议复核",
   reason:"能够重建数值，但缺少图注、脚本和日志，尚不清楚是否用于支持实测结论。",advice:"核实图示用途及作图数据源，暂不推断动机。"};
  case "已披露的模拟":return undefined;
 }
}
export function makeSample(which:Scenario):Report{
 const e=example(which);
 const summary=e?.reason||"作者在图注明确写明随机模拟，结论也仅限于模拟环境。曲线可重建符合实验设计。";
 return {
  title:"多模型分类实验与性能比较（模拟论文）",created:0,size:0,mode:"虚构数据 · "+which,reference:"示例基线表.csv",
  plain:{E01:summary,A01:"表 2 的三组测试准确率是 80%、83%、86%，等权均值为 83%。误取验证集的 87% 后，方法 A 从落后基线 2 个百分点变成领先 2 个百分点。",B01:"表 1 和表 4 有四列数值完全一致。表 4 的脚注写着「为方便比较，此处沿用表 1 的基线结果」。"},
  version:2,basis:{E01:evidence+" "+summary,A01:"表 2 的三列准确率与等权均值比对。",B01:"检查两张表中的重复数值与脚注。",C01:"第 4 页 P = 0.03，位于 [0, 1]。",L02:"附录图注存在未替换文字。"},
  ran:["A01","B01","C01","E01","L02"],findings:[
   ...(e?[e]:[]),
   {code:"A01",pattern:"关键列错用",category:"报告或制图错误",where:"第 4 页 · 表 2",
    evidence:"(80% + 83% + 86%) ÷ 3 = 83%。表中填的是验证集均值 87%，基线为 85%。",
    reason:"汇总公式引用了相邻的验证集列。",corroboration:"示例汇总表的公式指向验证集列，用三份测试记录复算得到 83%。",
    alternative:"核对了样本数、等权口径和舍入精度，可能是复制公式时列偏移。",
    coreLink:"摘要声称方法 A 优于基线，唯一依据是表 2。修正后 83% 低于基线的 85%。",impact:"一处错列就使主结果的排名反转。",
    advice:"改用测试列，更新总分、排名和摘要。",priority:"优先复核"},
   {code:"B01",where:"第 3 页 · 表 1 与第 6 页 · 表 4",evidence:"表 1 的 Base 和表 4 的对照组均为 71、74、82、89。表 4 脚注说明直接沿用表 1 的基线。",advice:"核对脚注，区分同一基线与独立实验。",priority:"建议复核"},
   {code:"L02",where:"附录 A · 图注",evidence:"“最后一组实验数据待补充”。",advice:"核实定稿是否已更新图表及图注。",priority:"信息提示"}
  ],notes:["示例用于演示分级。数字、脚本、日志与文件记录均为虚构，不计入个人记录。"]
 };
}
export const sample=makeSample(scenarios[0]);
