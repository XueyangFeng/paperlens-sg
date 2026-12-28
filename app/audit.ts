import {explain} from './plain';
import {groups,type Report,type Finding} from "./checks";
export const methods:Record<string,string>={
 A01:"末列与前列等权均值之差超过两倍最大末位舍入半宽。加权或分组均值须另算。",
 A03:"互斥且完备的组别人数之和应等于同一分析人群总数。",A04:"把各组比例相加，看看是否等于 100%。四舍五入造成的小差别可以接受。",
 A05:"按分子 ÷ 分母 × 100 复算，与印刷百分比比较，容许半个末位单位。",A06:"准确率、召回率和精确率若用百分比表示，范围应为 0% 至 100%。",A07:"标准差和标准误均为非负量。",A13:"同组同口径下 F1 = 2PR / (P+R)。用 P、R 的舍入上下限计算容许区间。",
 B01:"同一篇文章中，标签不同但至少四列数值逐格完全相同。先排除同一方法的别名。",B02:"正文与对照至少四列数值按现有列序逐格相同。引用同一基线可能合理。",
 B03:"等长行逐列相减，所有差与首列差相差小于 10⁻⁷。指标换算或统一校准可能解释。",B04:"按第一对分母非零的数值求倍率，逐列缩放后误差均小于 10⁻⁷。",
 B05:"至少六列，其中变化列占比不超过 20%，须查明更换的实验条件。",B06:"至少五列，分别取相邻其他行的最大或最小值，来自多个对手且差额固定。",
 B07:"同名对照行少数单元格改变，并跨过同表其他方法的极值。须先核实指标方向与表头。",B13:"同名或未标名的结果行重复。需要对照表头判断是否重复展示同一实验，不能据此推断数据造假。",
 C01:"概率应在 0 与 1 之间。先核实符号 p 表示概率。",C02:"精度有限时极小 P 值可能显示为 0，需查看未舍入值或报告上界。",C03:"区间下限应不大于上限。",C04:"对同一差值、同一双侧检验，95% 区间排除零通常对应 P < 0.05。",C13:"按标准正态分布复算双侧尾概率，计入 Z 值和 P 值的末位舍入误差。",
 D17:"至少 50 组不同的印刷数值对中，单个误差尾数占比达到 25% 时提示复查。这是经验筛查阈值，未经显著性校准。",D01:"等权单项整数评分之和应为整数，检查 n × 均值的舍入区间能否包含整数。",D03:"独立样本均值的标准误应为 SD / √n，计入两处舍入误差。",D04:"皮尔逊相关系数绝对值不超过 1。先排除变量重名。",D05:"同一组最小值、四分位数、中位数、上四分位数和最大值应依次非递减。",
 E04:"文内至少 12 点的等长序列按点序对齐，纵坐标绝对相关系数超过 0.999999。",E05:"跨文件按点序比较至少 12 点的等长曲线，允许纵向平移、缩放与反向，绝对相关系数超过 0.999999。",
 F01:"比较解码后的位图内容摘要，仅核对可提取像素。",F13:"逐文件比较提取到的原始媒体字节 SHA-256，不覆盖转码或链接视频。",
 I01:"同文非数值行去除空白、忽略大小写后完全一致，至少 60 字符。仅合并两处都连续的匹配行。",
 I02:"两份材料存在至少 18 个连续相同词元，中文按字、英文按词。",I03:"按相邻双词组计算 TF-IDF 余弦相似度，阈值为 0.84。模板、参考文献与术语密集段需单独核实。",
 J01:"正文方括号单个编号应能在编号文献表中找到。",J02:"同一文献表内方括号编号应唯一。",J03:"文献表中同一 DOI 出现多次，按小写且剔除尾部句点比较。",J04:"显式 DOI 前缀后应有 10.、4 至 9 位注册号、斜线和后缀。只检查格式。",J08:"匹配未编译的引用命令、问号引用或断开的交叉引用。",
 L01:"检索助手第一人称自述，需区分实验引文与作者正文。",L02:"检索 TODO、待补数据等未定稿标记。",L03:"检索要求忽略指令或提高评分的文字，需排除研究样例。",L04:"检索方向控制字符或连续至少三个零宽字符。",L05:"检索常见抽样函数及模拟占位标记，随机抽样本身并无异常。",L13:"同一连续字母串混用西里尔和拉丁字符，核对是否为专名、公式或 OCR 误识。"
};
for(const c of ["E01","E02","E03"])methods[c]="与122 个预设种子的均匀及正态序列比对，偏移 0–24，至少 12 点，|r| > 0.99999。模拟、示意图或公开种子均可造成吻合。";
export const eth=[
 ["跨稿重复结果与原创性声明","B02 B14 K05","需提供另一稿，核对是否至少一方声称是新结果。"],
 ["同表、已发表行或逐列最优值加固定偏移","B03 B06 B16","已发表表格须作为对照提供，确认列序与指标方向。"],
 ["少数基线值变动并改变第一名","B05 B07 B15","需提供同名基线，核对原始出版版本与比较口径。"],
 ["表内算术及平均值","A01 A02 A03 A04 A05","结合表头、权重、分母及舍入复算。"],
 ["同期未互引稿件的连续词串与 TF-IDF","I02 I03 I13 I15","需提供两稿，投稿时间与互引关系须另核。"],
 ["跨稿曲线缩放、平移或换标签","E04 E05 E13 E14","按样点序比较可提取曲线，标签结合图注复核。栅格取点另核。"],
 ["常用种子与伪随机序列","E01 E02 E03 E11 E12","NumPy 两类发生器、Python random。须排除合成示例并检查独立留出点。"],
 ["相同图像或视频","F01 F13 F12","位图内容及可提取的媒体原文件比对，转码视频需逐帧核查。"]
];
export const sources=[
 ["ETH Zürich · ICLR 2027","https://www.sri.inf.ethz.ch/blog/iclr2027-irregularities"],
 ["统计复算 · statcheck","https://cran.r-project.org/web/packages/statcheck/refman/statcheck.html"],
 ["Crossref · 相似文本","https://www.crossref.org/crosscheck/index.html"],
 ["Crossref · 撤稿记录","https://www.crossref.org/documentation/retrieve-metadata/retraction-watch/"],
 ["COPE · 批量操纵出版","https://publicationethics.org/sites/default/files/addressing-batch-article-manipulation.pdf"],
 ["EQUATOR · 报告规范","https://equator-network.org/library/"],
 ["NeurIPS · 复现清单","https://neurips.cc/public/guides/PaperChecklist"],
 ["ICMJE · 署名","https://www.icmje.org/recommendations/browse/roles-and-responsibilities/defining-the-role-of-authors-and-contributors.html"]
];
export const numeric=(s:string)=>(s.match(/±/g)||[]).length>=2||((s.match(/\d+(?:\.\d+)?/g)||[]).length>=4&&s.replace(/[^\d]/g,"").length>s.replace(/[^\p{L}]/gu,"").length);
export function mergeRepeats(input:Finding[]){
 const out:Finding[]=[];
 let last:{a:number,b:number,key:string,f:Finding,start:string,other:string,n:number}|undefined;
 for(const raw of input){
  const f={...raw};
  if(f.code==="I01"){
   const [snippet,other]=f.evidence.split("；也见 ");
   if(numeric(snippet)){
    f.code="B13";f.reason="片段含多组数值或 ± 误差项，旧记录按行匹配。摘录可能截断，尚不能确认各列含义一致。";
    f.advice="逐列对照两张表的任务、数据集、方法名、均值和误差。如果是同一基线，标明来源。若声称独立运行，应提供各次日志。";
   }else if(other){
    const a=parseInt(f.where.match(/第 (\d+) 行/)?.[1]||""),b=parseInt(other.match(/第 (\d+) 行/)?.[1]||"");
    const key=[f.where,other].map(s=>s.split(/第 \d+ 行/)[0]).join("|");
    if(last&&last.key===key&&last.a+1===a&&last.b+1===b){
     last.n++;last.a=a;last.b=b;
     last.f.where=last.start+" 至 "+a+" 行 / "+last.other+" 至 "+b+" 行";
     last.f.reason="两处各有连续 "+last.n+" 行逐行匹配，按一段计。正文与附录复述定理或定义可能合理。";
     last.f.evidence+="\n"+snippet;continue;
    }
    last={a,b,key,f,start:f.where,other,n:1};
    f.where+=" / "+other;f.evidence=snippet;
    f.advice="对读两处前后文，核实是否为附录复述、共用定义或模板。若作为不同贡献重复叙述，请说明关系并交叉引用。";
   }
  }
  out.push(f);
 }
 return out;
}
export const levels=["高风险","中风险","低风险"];
export function substantive(f:Finding){
 if(!["疑似数据编造","疑似数据篡改","疑似不当挪用"].includes(f.category||""))return false;
 if(!f.corroboration||f.corroboration.trim().length<12||!f.reason||!f.impact||!f.alternative)return false;
 if(/无独立|未能排除|无法排除|不能排除|无法确认|未确认|缺乏佐证|尚无|仅凭|未核实|需原始|无法核实/.test(f.corroboration))return false;
 return !["L01","L02","L04","D17","G01","G03","G15","A11","Q01","Q03","Q05","Q06","D07"].includes(f.code);
}
export const rank=(f:Finding)=>["优先复核","建议复核","信息提示"].indexOf(f.priority);
export function audit(r:Report,pending=false){
 const findings=(r.version?r.findings:mergeRepeats(r.findings)).slice().sort((a,b)=>rank(a)-rank(b));
 return groups.flatMap(g=>g.items.map(c=>{
  const k=c.code,issueList=findings.filter(f=>f.code===k),ai=c.type==="AI 审阅",external=c.type==="外部核验";
  const basis=r.basis?.[k],limited=r.limited?.includes(k);
  const processed=r.processed?.includes(k),ran=r.ran.includes(k),checked=!!r.reviewed?.includes(k)||ran;
  const waiting=pending&&r.processed&&!processed;
  const independent=r.comparison?.rows.filter(row=>row.codes.split(" ").includes(k))||[];
  const resolvedMatch=["I01","B13"].includes(k)&&processed&&r.reviewed?.includes(k)&&issueList.length>0;
  const cleared=(independent.some(row=>row.status==="未发现问题")||resolvedMatch)&&!issueList.some(f=>f.category)&&!waiting;
  const excluded=r.excluded?.filter(f=>f.code===k)||[];
  const potential=issueList.filter(f=>f.category!=="材料不足"&&!cleared);
  const hits=potential.map(f=>{
   if(substantive(f))return f;
   // A missing explanation alone is not an anomaly. Keep reproducibility doubts
   // below high unless a separate substantive finding warrants escalation.
   const capped=f.category==="可复现性"||f.category?.startsWith("疑似")||!f.category;
   return capped&&rank(f)===0?{...f,priority:"建议复核" as const}:f;
  }).sort((a,b)=>rank(a)-rank(b));
  const other=issueList.filter(f=>f.category==="材料不足");
  const verified=r.verified?.includes(k);
  const status=hits.length?levels[rank(hits[0])]:waiting?"审阅中":r.missing?.includes(k)?"需重检":cleared||verified?"未发现问题":other.length?"证据不足":r.na?.includes(k)?"不适用":external||r.unknown?.includes(k)||limited?"证据不足":checked&&basis?"未发现问题":checked?"待重检":ai&&pending?"审阅中":ai?"待重检":"材料不足";
  const base=(basis?(waiting?basis+" 正在补充全文复核。":basis):"")||(external?"需另行取得授权材料并核验，仅凭现有材料无法判断。":checked?"旧版未保存该项的完整判断依据，建议用新版重检。":ai?(pending?"等待模型返回本项依据。":"未取得本项有效审查记录。"):!r.reference&&["B02","B07","I02","I03","E05"].includes(k)?"需要上传对照材料。":"未提取到符合检查条件的对象，无法排除此项风险。");
  const note=[...independent.map(row=>"专项复算（"+row.status+"）　"+row.verified+" "+row.action),...(independent.length&&cleared&&/^E/.test(k)?["原自动审阅仅解析矢量图。本项结论来自补充的位图读点复算，限所列曲线与预设范围。"]: [base])].join("\n");
  return {...c,type:r.processed?(external?"文内预审 · 外部核验":ran?"程序核算 + 全文审阅":"全文审阅"):c.type,group:g.title,section:g.section,hits,other,cleared:cleared?issueList:excluded,status,brief:r.plain?.[k],note:explain(k,note,methods[k]||"",status),method:"",resolved:r.processed?!!processed:!external&&(!!hits.length||!!checked||!!r.na?.includes(k)||!!r.unknown?.includes(k)||!ai)};
 }));
}

// A result can merit verification without being evidence of misconduct.
// Curated comparisons may combine several checks about the same experiment.
export function focusItems(r:Report,rows:ReturnType<typeof audit>){
 const used=new Set<string>();
 const focus:{label:string,code:string,why:string,next:string}[]=[];
 for(const x of r.comparison?.rows||[]){
  const codes=x.codes.split(/\s+/);
  codes.forEach(k=>used.add(k));
  if(x.status!=="中等关注"||rows.some(c=>codes.includes(c.code)&&c.hits.length))continue;
  const linked=rows.find(c=>codes.includes(c.code)&&c.other.length);
  focus.push({label:x.label,code:linked?.code||codes[0],why:x.verified,next:x.action});
 }
 for(const row of rows){
  if(used.has(row.code)||row.hits.length||!row.other.length)continue;
  if(!/^(A0[1-6]|A1[356]|B0[2-7]|C0[134]|C13|D01|D17|E0[1-5]|G08|G13|H03|H13)$/.test(row.code))continue;
  const f=row.other.find(f=>f.priority!=="信息提示"&&f.category!=="材料不足"&&(f.evidence.match(/\d+(?:\.\d+)?/g)||[]).length>=2);
  if(f)focus.push({label:row.label,code:row.code,why:f.evidence,next:f.advice});
 }
 return focus;
}
