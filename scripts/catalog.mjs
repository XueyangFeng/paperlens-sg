import {checks,groups,sections} from "../app/checks.ts";
import {build} from "esbuild";
const bundle=await build({entryPoints:["app/audit.ts"],platform:"node",bundle:true,format:"esm",write:false});
const {methods,eth,sources}=await import("data:text/javascript;base64,"+Buffer.from(bundle.outputFiles[0].contents).toString("base64"));
import {writeFileSync} from "node:fs";
const summary=["规则筛查","AI 审阅","外部核验"].map(m=>m+" "+checks.filter(x=>x.type===m).length+" 项").join(" · ");
const rows=["# PaperLens 论文镜 · 学术诚信检查清单","",groups.length+" 个专题 · "+checks.length+" 项　｜　"+summary,"",
"## 使用说明","",
"本清单适合作者投稿前自检和审稿复核。程序匹配只给出可回查的线索。学术不端认定需要原始材料、作者说明和独立复核。学科、机构与期刊有额外规定时，应另行补充。",
"",
"- **规则筛查**按可读取内容运行。检查范围受版式、提取质量、列名、数字格式和对照材料影响，未触发不代表不存在问题。",
"- **AI 审阅**需要站点接通 GPT-6.3 Astra。深度检测审阅全部编号，包括程序核算和外部项目的文内预审。编号遗漏或记录冲突时报告显示未完成。",
"- **外部核验**需要有权限的人员另行取得原始数据、文献、日志或伦理文件。系统不访问其他用户的论文。",
"- **复核次序**先查原稿页码和计算，再核对共享基线、舍入、模板、模拟和引文。确认问题是否改变结论，并记录原始证据、复算过程、合理解释、作者回应和复核意见。",
"",
"方法参考 [ETH Zürich SRI Lab 的 ICLR 2027 数值异常分析](https://www.sri.inf.ethz.ch/blog/iclr2027-irregularities)。论文镜只比对本次提交的材料，没有连接该研究的投稿库。",""];
rows.push("## ETH 公开方法对照","",
 "| 核查内容 | 检查编号 | 使用条件 |","|---|---|---|",...eth.map(x=>"| "+x.join(" | ")+" |"),"",
 "## 公开方法与规范","",...sources.map(([title,url])=>"- ["+title+"]("+url+")"),"",
 "这些来源用于设计检查，不表示网站已接入相关数据库。外部调查项目仅预审文内信息。","");
for(const s of sections){
 rows.push("## "+s,"");
 for(const g of groups.filter(g=>g.section===s)){
  rows.push("### "+g.title,"","| 编号 | 检查项 | 核验方式 | 程序判据或补核条件 |","|---|---|---|---|",...g.items.map(c=>"| "+[c.code,c.label,c.type==="规则筛查"?"核算与全文审阅":c.type,methods[c.code]?.replaceAll("|","∣")||(c.type==="外部核验"?"限文内预审，另需授权材料":"结合原文位置和上下文逐项核实")].join(" | ")+" |"),"");
 }
}
rows.push("## 筛查边界与取证建议","",
"**表格**　保留表头、指标方向、方法名及原始精度。纯数字行前可加方法名，均值列置于末尾并标为 Mean、Avg 或均值。长行近似匹配要求至少六列且差异不超过五分之一。排名反转检查需要对照文件中相同方法名、相同列序和相邻可比行。",
"",
"**统计**　均值、标准差、标准误和样本量尽量放在同一行，例如 n=20, mean=2.15, SD=1.2, SE=0.27。GRIM 仅检查显式标注为整数评分或 Likert 的简单均值，无法替代原始数据复算。",
"",
"**曲线**　限可读取的 PDF 矢量折线和 CSV 数值列。取 122 个预设种子、三类发生器、正态和均匀抽样、0 至 24 点起始偏移。以至少 12 个、至多 48 个前缀点的绝对相关系数超过 0.99999 为线索。须检查原始日志、未用于匹配的点、随机模拟说明及多重比较效应。栅格图片、复杂平滑或错位采样可能无法识别。",
"",
"**图像**　用内容散列比对提取到的位图。结果会受图像重新编码、颜色空间、裁剪和缩放影响。重复徽标和公共图例通常有合理解释。",
"",
"**文字**　连续词元和双词组 TF-IDF 仅比对本次提供的材料。中文按字、英文按字母数字串分词。匹配结果不能当作全库查重率。文献编号仅对可解析的方括号编号进行比对。","",
"**报告**　每个程序检查项最多保留 60 处候选。主报告仅计有独立佐证的疑似编造、篡改或挪用，同一检查项按最高风险计一次。说明缺失、一般性矛盾与复现问题另列。文本结果和打印版均包含逐项覆盖情况。");
writeFileSync("检查清单.md",rows.join("\n"));
console.log(summary);
