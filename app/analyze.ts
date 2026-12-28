import {doiContinuation} from "./doi.mjs";
import type {Input} from "./read";
import type {Report,Finding} from "./checks";
import {mergeRepeats,numeric} from "./audit";
import vectors from "./vectors.json";

function lines(t:Input){
 let page="";
 return t.text.replace(/\r/g,"").split("\n").map((str,i)=>{
  if(/^〔第 \d+ 页〕$/.test(str))page=str;
  return {s:str.trim().replace(/[−–]/g,"-").replace(/％/g,"%"),loc:page+"第 "+(i+1)+" 行"};
 }).filter(l=>l.s);
}
function correlation(a:number[],b:number[],n:number,start=0){
 let x=0,y=0,xx=0,yy=0,xy=0;
 for(let i=0;i<n;i++){let u=a[i],v=b[i+start];x+=u;y+=v;xx+=u*u;yy+=v*v;xy+=u*v}
 const den=(xx-x*x/n)*(yy-y*y/n);
 return den>1e-17?(xy-x*y/n)/Math.sqrt(den):0;
}
// Keep seed selection, offset and scale fixed after the original prefix search.
// A strong correlation on that prefix says nothing about the unseen points.
function checkTail(a:number[],b:number[],n:number,start:number){
 const end=Math.min(100,a.length,b.length-start);
 if(end<=n)return "没有后续点可供独立复核。";
 let mx=0,my=0,min=Infinity,max=-Infinity;
 for(let i=0;i<n;i++){
  mx+=b[start+i];my+=a[i];min=Math.min(min,a[i]);max=Math.max(max,a[i]);
 }
 mx/=n;my/=n;
 let xx=0,xy=0;
 for(let i=0;i<n;i++){
  const dx=b[start+i]-mx;
  xx+=dx*dx;xy+=dx*(a[i]-my);
 }
 if(!xx||max<=min)return "缺少可拟合的变化范围。";
 const scale=xy/xx,offset=my-mx*scale,tolerance=(max-min)*1e-5;
 let prefix=0,held=0,worst=0;
 for(let i=0;i<end;i++){
  const err=Math.abs(a[i]-(offset+scale*b[start+i]));
  if(!Number.isFinite(err))return "数值超出计算范围，无法核实后续点。";
  if(err<=tolerance){if(i<n)prefix++;else held++}
  if(i>=n)worst=Math.max(worst,err);
 }
 return "固定比例和偏移后，前段 "+prefix+"/"+n+" 点、留出段 "+held+"/"+(end-n)+" 点吻合。容差为前段极差的十万分之一，留出段最大误差 "+worst.toPrecision(3)+"。"+
  (end<a.length?"只核对前 "+end+" 点。":"")+(held<end-n||prefix<n?"未能逐点重建。":"仍须核对曲线用途及原始记录。");
}
const words=(s:string)=>s.toLowerCase().match(/[\u3400-\u9fff]|[a-z0-9]+/g)||[];
function weight(s:string){
 const w=words(s),map=new Map<string,number>();
 for(let i=0;i<w.length-1;i++){
  const k=w[i]+" "+w[i+1];map.set(k,(map.get(k)||0)+1);
 }
 return map;
}
function tfidf(items:Map<string,number>[]){
 const df=new Map<string,number>();
 for(const v of items)v.forEach((_,term)=>df.set(term,(df.get(term)||0)+1));
 for(const v of items){
  let norm=0;
  v.forEach((freq,k)=>{
   const weight=(1+Math.log(freq))*(1+Math.log((1+items.length)/(1+df.get(k)!)));
   v.set(k,weight);norm+=weight**2;
  });
  v.forEach((x,k)=>v.set(k,x/Math.sqrt(norm)));
 }
}
const tolerance=(s:string)=>0.5*10**-(s.split(".")[1]?.length||0);
function stats(s:string,loc:string,run:(c:string)=>void,flag:(code:string,loc:string,evidence:string,advice:string)=>void){
 const num=String.raw`(-?(?:\d+\.?\d*|\.\d+))`;
 const metric=(key:string)=>s.match(new RegExp("(?:"+key+")\\s*[:=：]\\s*"+num,"i"))?.[1];
 const n=Number(metric("\\bn|样本量")),mean=metric("均值|\\bmean|\\bM"),sd=metric("\\bSD|标准差"),se=metric("\\bSE|标准误");
 if(n>1&&Number.isInteger(n)){
  const aggregate=/\bweighted\s+mean\b|\bmean\s+across\s+(?:runs|trials|items)\b|加权均值|加权平均|多题平均|多轮平均/i.test(s);
  if(mean&&!aggregate&&/整数评分|整数计分|integer (?:scores?|ratings?)|likert/i.test(s)){
   run("D01");
   if(Math.abs(n*(+mean)-Math.round(n*(+mean)))>n*tolerance(mean)+1e-8)
    flag("D01",loc,s.slice(0,180)+"；均值乘以样本量为 "+Number((n*+mean).toFixed(6))+"，舍入区间内无整数。","核对是否为单项整数、等权且无缺失的得分。多题平均或加权可解释这一现象。");
  }
  if(sd&&se&&+se>=0&&+sd>=0){
   run("D03");
   const expected=+sd/Math.sqrt(n);
   if(Math.abs(+se-expected)>tolerance(se)+tolerance(sd)/Math.sqrt(n)+1e-9)
    flag("D03",loc,s.slice(0,180)+"；按 SD / √n 重算为 "+expected.toPrecision(5),"检查是否为独立观测的均值标准误，复杂抽样或聚类标准误可能不同。");
  }
 }
 const pr=metric("\\bprecision|精确率"),rec=metric("\\brecall|召回率"),f1=metric("\\bF1");
 if(pr&&rec&&f1&&!/macro|weighted|宏平均|加权/i.test(s)&&[pr,rec,f1].every(x=>+x>=0&&+x<=100)&&+pr+ +rec>0){
  const calc=(sign:number)=>{
   const a=Math.max(0,+pr+sign*tolerance(pr)),b=Math.max(0,+rec+sign*tolerance(rec));
   return a+b?2*a*b/(a+b):0;
  };
  run("A13");
  if(+f1+tolerance(f1)<calc(-1)-1e-8||+f1-tolerance(f1)>calc(1)+1e-8)
   flag("A13",loc,s.slice(0,200)+"，按同一口径重算 F1 为 "+calc(0).toPrecision(5),"确认三项同为百分数或同为小数。排除逐类计算后平均、不同阈值和不同样本。");
 }
 const z=metric("\\bz"),prob=metric("\\bp");
 if(z&&prob&&+prob>=0&&+prob<=1&&/双侧|双尾|two[- ](?:tailed|sided)/i.test(s)&&!/adjusted|corrected|校正/i.test(s)){
  const tail=(x:number)=>{
   const t=1/(1+0.2316419*x);
   return 2*Math.exp(-x*x/2)/Math.sqrt(2*Math.PI)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
  };
  const a=Math.abs(+z),tol=tolerance(prob)+2e-7;
  run("C13");
  if(+prob+tol<tail(a+tolerance(z))||+prob-tol>tail(Math.max(0,a-tolerance(z))))
   flag("C13",loc,s.slice(0,220)+"，双侧重算 P ≈ "+tail(a).toPrecision(5),"确认检验为标准正态双侧、未经校正，且统计量与 P 值对应同一比较。");
 }
 const q=[metric("\\bmin|最小值"),metric("\\bQ1|下四分位数"),metric("中位数|\\bmedian|\\bQ2"),metric("\\bQ3|上四分位数"),metric("\\bmax|最大值")].filter(x=>x!==undefined).map(Number);
 if(q.length>=2){
  run("D05");
  if(q.some((x,i)=>i>0&&x<q[i-1]))flag("D05",loc,s.slice(0,180),"按最小值、下四分位数、中位数、上四分位数、最大值顺序检查，先确认均为同一组。");
 }
 const ci=s.match(/95\s*%\s*(?:CI|置信区间)\s*[:：=]?\s*[\[(（]\s*(-?[\d.]+)\s*[,，~至]\s*(-?[\d.]+)/i);
 const p=metric("\\bp");
 if(ci&&p&&+p>0&&+p<1&&+p!==.05&&+ci[1]<+ci[2]&&/均值差|差值|mean difference|risk difference/i.test(s)){
  run("C04");
  if(+ci[1]*+ci[2]!==0&&(+ci[1]*+ci[2]>0)!==(+p<.05))
   flag("C04",loc,s.slice(0,230),"核实同一差值、同一双侧检验与 95% 区间是否一致，检查校正和舍入影响。");
 }
 const parts=s.match(/(?:分组人数|group sizes)\s*[:：=]\s*([\d,， 、+]+)\s*[;；]\s*(?:总人数|合计|total)\s*[=：:]\s*(\d+)/i);
 if(parts){
  run("A03");
  const sum=(parts[1].match(/\d+/g)||[]).reduce((a,x)=>a+Number(x),0);
  if(sum!==Number(parts[2]))flag("A03",loc,parts[0]+"；各组合计 "+sum,"确认各组互斥、无遗漏，且使用同一分析人群。");
 }
 const ratios=s.match(/(?:各组占比|构成比|group proportions)\s*[:：=]\s*((?:[\d.]+\s*%\s*[,，、 ]*\s*){2,})/i);
 if(ratios){
  run("A04");
  const values=ratios[1].match(/[\d.]+/g)||[];
  const total=values.reduce((a,x)=>a+Number(x),0);
  if(Math.abs(total-100)>values.reduce((a,x)=>a+tolerance(x),0)+1e-8)
   flag("A04",loc,ratios[0]+"；合计 "+Number(total.toFixed(5))+"%","确认列明了全部互斥类别，排除多选或不同分母。");
 }
}
export function analyze(main:Input,ref?:Input):Report{
 const report:Report={version:2,basis:{},limited:[],title:main.name,created:Date.now(),size:main.text.length,mode:'规则筛查',reference:ref?.name||'',ran:[],findings:[],notes:[...main.notes,...(ref?.notes||[]).map(s=>"对照材料："+s)]};
 const ran=new Set<string>(),counts:Record<string,number>={};
 const units:Record<string,number>={};
 const run=(codes:string)=>codes.split(" ").forEach(c=>{ran.add(c);units[c]=(units[c]||0)+1});
 function flag(code:string,where:string,evidence:string,advice:string,priority:Finding["priority"]="建议复核"){
  ran.add(code);counts[code]=(counts[code]||0)+1;
  if(counts[code]<=60)report.findings.push({code,where,evidence:evidence.slice(0,1800),advice,priority});
 }
 const errors:string[]=[];
 const mainLines=lines(main),other=ref?lines(ref):[],seen=new Map<string,string>(),ids=new Map<string,string>(),cites=new Map<string,string>();
 let refs=false,avg=0;
 const rows:{loc:string,v:number[],s:string,ref:boolean,block:number,label:string}[]=[];
 let block=0;
 const patterns:[string,RegExp,string][]=[
 ["A07",/(?:标准差|标准误|\bSD|\bSE|±)\s*[:=：]?\s*-\s*\d/i,"核实负号、误差类型和排版。"],
 ["J04",/(?:doi\s*:\s*|doi\.org\/)(?!\s*10\.\d{4,9}\/[a-z0-9])\S+/i,"在 DOI 登记机构核对原始标识符，留意换行。"],
 ["J08",/\\cite\{[^}]*\}|\[\?\??\]|Error! Reference source not found|错误!未找到引用源/i,"重新编译文献并检查交叉引用。"],
 ["L01",/as an ai (?:language )?model|作为(?:一名|一个)?(?:人工智能|AI).*?模型/i,"核对是否为研究中的示例或未清理的助手回复。"],
 ["L02",/\b(?:TODO|TBD|FIXME|lorem ipsum|placeholder data|XX\.XX)\b|待补充|待填写|此处插入|占位数据/i,"核对最终数据和图注，替换草稿内容。"],
 ["L03",/ignore (?:all )?(?:previous|prior) instructions|give (?:this|the) paper (?:a )?(?:positive|high)|忽略(?:此前|之前|以上|所有)指令|请给(?:本文|本论文)高分/i,"区分提示注入研究示例和无关审稿指令。"],
 ["L04",/[\u202a-\u202e\u2066-\u2069]|[\u200b-\u200d\ufeff]{3,}/,"检查排版、双向语言或转换工具引入的字符。"],
 ["L13",/[a-z][а-яё]|[а-яё][a-z]/i,"核对字符原始编码与排版语言，排除 OCR 或多语言专名。"],
 ["L05",/(?:np|numpy)\.random\.|random\.(?:gauss|uniform|random)\(|模拟占位/i,"核实模拟用途与绘图数据来源。随机抽样本身很常见。"]
 ];
 const readable=mainLines.filter(l=>!/^〔第 \d+ 页〕$/.test(l.s));
 if(readable.length)run("J08 L01 L02 L03 L04 L05 L13");
 if(readable.some(l=>/标准差|标准误|\bSD\b|\bSE\b|±/i.test(l.s)))run("A07");
 if(readable.some(l=>/doi\s*:|doi\.org\//i.test(l.s)))run("J04");
 for(const [dataset,paired] of [[other,true],[mainLines,false]] as const){
  avg=0;block++;
  for(const [line,{s,loc}] of dataset.entries()){
   if(s.length>5000&&!report.notes.includes("超长行未参与表格推断。"))report.notes.push("超长行未参与表格推断。");
   const weighted=/\b(?:weighted|micro)[\s_-]*(?:avg|mean|average)|加权(?:平均|均值)|\b(?:avg|mean)\s*@\s*\d/i.test(s);
   const lastMean=/(?:\bavg\.?|\bmean|平均值?|均值)\s*\|?$/i.test(s);
   if(weighted)avg=0;
   else if(lastMean)avg=25;
   else if(/^(?:〔第 \d+ 页〕|Table\s+\d|表\s*\d)|\bavg\b|\bmean\b|平均|均值/i.test(s))avg=0;
   const fixed=s.replace(/(\d)\s*\.\s+(\d)/g,"$1.$2").replace(/(\d)\s+\.(\d)/g,"$1.$2");
   if(!paired){
    const pairs=Array.from(fixed.matchAll(/(\d+(?:\.\d+)?)\s*±\s*(\d+\.\d+)/g),m=>m[1]+"±"+m[2]);
    if(pairs.length>=2)errors.push(...pairs);
   }
   const unit=s.length<5000?fixed.replace(/\s*±\s*-?(?:\d+(?:\.\d+)?|\.\d+)%?/g," ").replace(/(?:\b(?:mean|avg)|平均值?|均值)\s*[:：=]?\s*/ig," ").split(/[\s|,;，]+/).filter(Boolean):[];
   const first=unit.findIndex(k=>/^-?(?:\d+\.?\d*|\.\d+)%?$/.test(k));
   const nums=first>=0?unit.slice(first):[],v=nums.map(x=>Number(x.replace("%","")));
   if(v.length>=3&&v.length<=150&&v.every(Number.isFinite)){
    if(v.length>=4&&new Set(v).size>=3)rows.push({v,loc:(paired?"对照 ":"")+loc,s,ref:paired,block,label:unit.slice(0,first).join(" ").toLowerCase()});
    const inlineMean=/(?:\bmean\b|\bavg\b|平均值?|均值)\s*[:：=|]?\s*-?[\d.]+%?\s*\|?$/i.test(s);
    if(!paired&&!weighted&&(avg>0||inlineMean)){
     run("A01");const mean=v.slice(0,-1).reduce((a,b)=>a+b,0)/(v.length-1);
     const tol=Math.max(...nums.map(n=>0.5*10**-(n.replace("%","").split(".")[1]?.length||0)));
     if(Math.abs(mean-v.at(-1)!)>2*tol+1e-8)flag("A01",loc,s+"；按等权重算为 "+Number(mean.toFixed(5))+"。","核对列范围、分组权重和缺失值。");
    }
   }else block++;
   avg--;if(paired)continue;
   stats(s,loc,run,flag);
   // Keep line numbers and other checks on the original text.
   let doiLine=s;
   for(let j=1;j<=2;j++){
    const suffix=doiContinuation(doiLine,dataset[line+j]?.s);
    if(!suffix)break;
    doiLine+=suffix;
   }
   for(const [c,re,hint] of patterns){const m=re.exec(c==="J04"?doiLine:s);if(m)flag(c,loc,s.slice(Math.max(0,m.index-32),m.index+115),hint,c==="L04"?"信息提示":"建议复核")}
   for(const m of s.matchAll(/(\d+)\s*\/\s*(\d+)\s*[（(=：:]\s*(\d+(?:\.\d+)?)\s*%/g)){
    if(+m[2]>0)run("A05");const expected=100*(+m[1])/(+m[2]);
    if(+m[2]>0&&Math.abs(expected-Number(m[3]))>0.50001*10**-(m[3].split('.')[1]?.length||0))flag("A05",loc,m[0]+"，重算为 "+expected.toFixed(3)+"%","核实分母、计数和报告精度。","优先复核");
   }
   for(const m of s.matchAll(/(?:准确率|召回率|精确率|\baccuracy|\brecall|\bprecision)\s*(?:为|is|of|[=:：])?\s*(-?[\d.]+)\s*%/gi))
    {run("A06");if(+m[1]<0||+m[1]>100)flag("A06",loc,m[0],"核对是否把相对增幅写成了准确率。","优先复核");}
   for(const m of s.matchAll(/(?:\b([pr])|([pP])\s*值)\s*[=＝]\s*(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/gi)){
    const p=m[1]?.toLowerCase()!=="r",n=+m[3]; run(p?"C01 C02":"D04");
    if(n>1||n<(p?0:-1))flag(p?"C01":"D04",loc,m[0],"请确认变量确为相应统计量，并复查小数点及原始输出。","优先复核");
    if(p&&n===0)flag("C02",loc,m[0],"检查是否因舍入显示为零，可按计算精度报告上界。");
   }
   for(const m of s.matchAll(/(?:\bCI|置信区间)\s*[:：=]?\s*[\[(（]?\s*(-?[\d.]+)\s*[,，~至]\s*(-?[\d.]+)/gi)){run("C03");if(+m[1]>+m[2])flag("C03",loc,m[0],"核对区间上下限顺序。");}
   if(/^(?:\d+\.?\s*)?(references|bibliography|参考文献)\s*[:：]?$/i.test(s))refs=true;
   if(refs){
    const m=s.match(/^\[(\d+)\]/);
    if(m){run("J02");if(ids.has(m[1]))flag("J02",loc,m[0]+" 同时见 "+ids.get(m[1]),"检查是否有多组独立编号。");ids.set(m[1],loc)}
    for(const x of doiLine.matchAll(/\b10\.\d{4,9}\/[-._;()/:a-z0-9]+/ig)){
     if((x.index??0)>=s.length)continue; // A complete DOI on the next line is counted there.
     const d=x[0].toLowerCase().replace(/[.;]+$/,"");
     if(d.endsWith("/"))continue;
     run("J03");if(seen.has(d))flag("J03",loc,d+" 同时见 "+seen.get(d),"确认是否同一作品的多个条目。");seen.set(d,loc)
    }
   }else for(const c of s.matchAll(/\[(\d{1,3})\]/g))cites.set(c[1],loc);
   const norm=s.replace(/\s/g,"").toLowerCase();
   if(norm.length>=60&&!numeric(s)){
    run("I01");
    if(seen.has(norm))flag("I01",loc,s.slice(0,1400)+"；也见 "+seen.get(norm),"排查页眉、模板或确需重复的定义。","信息提示");
    seen.set(norm,loc);
   }
  }
 }
 const unique=Array.from(new Set(errors));
 if(unique.length>=50){
  run("D17");
  const tally=Array.from({length:10},(_,d)=>unique.filter(x=>x.endsWith(String(d))).length);
  const peak=Math.max(...tally),digit=tally.indexOf(peak);
  const summary=errors.length+" 组结果与误差，按印刷数值对去重后 "+unique.length+" 组。末位 0 至 9 的次数为 "+tally.join("、")+"。";
  if(peak>=.25*unique.length)flag("D17","全文 · 每行至少两组结果及误差",summary+"末位 "+digit+" 占 "+peak+"/"+unique.length+" = "+(100*peak/unique.length).toFixed(2)+"%。未去重时为 "+errors.filter(x=>x.endsWith(String(digit))).length+"/"+errors.length+"。","按任务、表格、保留位数、重复基线和误差定义分层。用每次独立运行记录复算；不以均匀分布假设直接认定造假。");
  report.notes.push(summary);
 }
 if(ids.size&&cites.size){run("J01");for(const [id,l] of cites)if(!ids.has(id))flag("J01",l,"引文 ["+id+"] 在编号文献表中未匹配。","排除公式、数组下标和文献跨行问题。")}
 const compare="确认数据集、列顺序与指标一致，检查是否已注明共享基线或合法转引。";
 const reduced=[...rows.filter(x=>x.ref).slice(0,350),...rows.filter(x=>!x.ref).slice(0,500)];
 if(rows.length>reduced.length)report.notes.push("表格仅比对正文前 500 行、对照前 350 行候选数列。");
 for(const [i,a] of reduced.entries()){
  if(a.ref)continue;
  const peers=reduced.filter(x=>x!==a&&x.block===a.block&&x.v.length===a.v.length);
  if(peers.length>=2&&a.v.length>=5){
   run("B06");
   for(const sign of [1,-1]){
    const gaps=a.v.map((x,k)=>sign*x-Math.max(...peers.map(p=>sign*p.v[k])));
    const winners=new Set(gaps.map((d,k)=>peers.findIndex(p=>Math.abs(sign*(a.v[k]-p.v[k])-d)<1e-7)));
    if(winners.size>1&&gaps[0]>0&&gaps.every(g=>Math.abs(g-gaps[0])<1e-7))
     flag("B06",a.loc,a.s.slice(0,150)+"；每列相对于其余行"+(sign>0?"最大":"最小")+"值的差距均为 "+Number(gaps[0].toFixed(6)),"确认相邻行属于同一张表，指标方向一致且未使用合成上界。");
   }
  }
  for(let j=0;j<i;j++){
   const b=reduced[j];if(b.v.length!==a.v.length)continue;
   const same=b.ref?"B02":a.label&&b.label&&a.label!==b.label?"B01":"B13";
   run(same+" B03 B04");if(a.v.length>=6)run("B05");
   const diff=a.v.map((n,k)=>n-b.v[k]),ratio=a.v[b.v.findIndex(Boolean)]/b.v.find(Boolean)!;
   const code=diff.every(x=>x===0)?same:diff.every(x=>Math.abs(x-diff[0])<1e-7)?"B03":a.v.every((x,k)=>Math.abs(x-b.v[k]*ratio)<1e-7)?"B04":a.v.length>=6&&diff.filter(Boolean).length<=Math.floor(a.v.length/5)?"B05":"";
   if(code==="B05"&&b.ref&&peers.length&&a.label&&a.label===b.label){
    run("B07");
    const flips=diff.flatMap((d,k)=>{
     if(!d)return [];
     const low=Math.min(...peers.map(x=>x.v[k])),high=Math.max(...peers.map(x=>x.v[k]));
     return [high,low].some(edge=>(a.v[k]-edge)*(b.v[k]-edge)<0)?[k+1]:[];
    });
    if(flips.length)flag("B07",a.loc+" / "+b.loc,"第 "+flips.join("、")+" 个数值列更换同名基线后发生极值排名反转。"+a.s.slice(0,120)+" ↔ "+b.s.slice(0,120),compare,"优先复核");
   }
   if(code){
    const delta=code==="B03"?"固定差 "+Number(diff[0].toFixed(7)):code==="B04"?"倍率 "+Number(ratio.toPrecision(7)):code==="B05"?"变动列 "+diff.flatMap((d,k)=>d?[String(k+1)+"（"+b.v[k]+" → "+a.v[k]+"）"]:[]).join("、"):"逐列一致";
    flag(code,a.loc+" / "+b.loc,a.v.length+" 个数值列"+delta+"（± 后误差项另核）\n"+a.s.slice(0,780)+"\n↔ "+b.s.slice(0,780),compare,code==="B13"?"信息提示":"建议复核");
   }
  }
 }
 if(ref&&other.length){
  const tokenize=(t:string)=>words(t).slice(0,120000);
  const x=tokenize(main.text),y=tokenize(ref.text),shingles=new Set<string>();
  if(x.length>=18&&y.length>=18){
   run("I02");
   for(let i=0;i<=y.length-18;i++)shingles.add(y.slice(i,i+18).join(" "));
   for(let i=0;i<=x.length-18;i++){
    const seq=x.slice(i,i+18).join(" ");if(shingles.has(seq)){flag("I02","正文第 "+(i+1)+" 个词元起",seq,"核实是否为已标注引用、固定术语或模板。");i+=17}
   }
  }
  const paragraphs=(arr:typeof other)=>arr.filter(a=>a.s.length>=60).slice(0,250).map(a=>({...a,w:weight(a.s.slice(0,800))}));
  const ys=paragraphs(other),xs=paragraphs(mainLines);
  tfidf([...xs,...ys].map(x=>x.w));
  if(xs.length&&ys.length)run("I03");
  for(const a of xs)for(const b of ys){
   if(a.s===b.s)continue;
   let sim=0;a.w.forEach((n,k)=>sim+=n*(b.w.get(k)||0));
   if(sim>0.84){flag("I03",a.loc+" / 对照"+b.loc,"双词组 TF-IDF 余弦相似度 "+sim.toFixed(3)+"；"+a.s.slice(0,110)+" ↔ "+b.s.slice(0,110),"检查出处及改写范围。");break}
  }
  report.notes.push("文字对照限双方前 12 万词元的连续 18 词元匹配，以及前 250 个长行各 800 字符的双词组 TF-IDF 比较。");
 }
 for(const kind of ["raw","pixel"]){
  const eligible=(img:Input["images"][number])=>(img.key.startsWith("raw:")?"raw":"pixel")===kind;
  const code=kind==="raw"?"F13":"F01";
  const hashes=new Map(ref?.images.filter(eligible).map(a=>[a.key,"对照 "+a.loc]));
  for(const a of main.images.filter(eligible)){
   if(hashes.size)run(code);
   if(hashes.has(a.key))flag(code,a.loc+" / "+hashes.get(a.key),(kind==="raw"?"内嵌媒体原文件":"解码位图")+"的 SHA-256 相同，摘要前缀 "+a.key.replace(/^raw:/,"").slice(0,24),"排除徽标、共用图例、合法重复展示及已标注引用。");
   hashes.set(a.key,a.loc);
  }
 }
 const curves=(ref?.curves||[]).map(c=>({...c,ref:true}));
 const csv=ref?.name.toLowerCase().endsWith(".csv")?ref.curves.map(c=>({...c,loc:"对照 "+c.loc,aux:true})):[];
 for(const c of [...main.curves.map(x=>({...x,aux:false})),...csv]){
  if(c.v.length<12||new Set(c.v).size<6)continue;
  run("E01 E02 E03");
  for(const seq of vectors){
   for(let k=0;k<=24;k++){
    const n=Math.min(c.v.length,48-k),r=correlation(c.v,seq.v,n,k);
    if(Math.abs(r)>.99999){
     flag(seq.code,c.loc,seq.name+"，从第 "+(k+1)+" 个随机数起，前 "+n+" 点 |r|="+Math.abs(r).toFixed(7)+"。"+checkTail(c.v,seq.v,n,k),
      "对照图注、绘图脚本和原始日志，核实是否为示意图、模拟实验、占位文件或列错位。仅凭数值对应无法判断作者动机。","优先复核");
     break;
    }
   }
  }
  if(c.aux)continue; for(const a of curves){
   if(a.v.length!==c.v.length)continue;
   const code=a.ref?"E05":"E04";run(code);
   const r=correlation(c.v,a.v,a.v.length);
   if(Math.abs(r)>.999999)flag(code,c.loc+" / "+(a.ref?"对照 ":"")+a.loc,c.v.length+" 个等序点，纵坐标 r="+r.toFixed(7),"排除坐标轴、共同参考线和重复绘制的同一实验。");
  }
  curves.push({...c,ref:false});
 }
 if(main.curves.length||csv.length)report.notes.push("随机指纹取 122 个种子，均匀与正态抽样，起点偏移 0–24。用前 12–48 点找候选，再固定比例和偏移核验后续点，合计最多 100 点。未覆盖去趋势、复杂平滑及所有可能的脚本。");
 for(const [code,count] of Object.entries(counts))if(count>60){report.limited!.push(code);report.notes.push(code+" 命中 "+count+" 处，仅保留前 60 处证据。")}
 report.findings=mergeRepeats(report.findings);
 if(rows.length>reduced.length)report.limited!.push("B01","B02","B03","B04","B05","B06","B07","B13");
 if(ref&&(words(main.text).length>120000||words(ref.text).length>120000))report.limited!.push("I02");
 if(ref&&[mainLines,other].some(d=>d.filter(x=>x.s.length>=60).length>250||d.some(x=>x.s.length>800)))report.limited!.push("I03");
 if(report.notes.some(s=>s.includes("文字层过少")))report.limited!.push(...[...ran].filter(k=>!/^E|^F/.test(k)));
 for(const code of ran){
  const scope=["L01","L02","L03","L04","L05","L13","J04","J08","A07"].includes(code)?"扫描 "+readable.length+" 行提取文本":code==="J01"?cites.size+" 个引文编号与 "+ids.size+" 个文献编号比对":code==="I02"?"对读主稿与对照稿的连续词元":code==="I03"?"对读两稿可提取长行":(units[code]||1)+" 次候选检查";
  report.basis![code]=scope+"，"+(counts[code]?"命中 "+counts[code]+" 处":"可查范围内未触发")+"。"+(report.limited!.includes(code)?"仅完成部分材料核查。":"");
 }
 report.ran=[...ran].sort();return report;
}
