import {useState} from "react";
import {Wallet,ChevronDown} from "lucide-react";
import type {ApiCost} from "./checks";

type Total={nanoUsd:number,priced:number,pending:number,missing:number};
type Day=Total&{owner:string,day:string};
export type Costs={today:string,days:Day[]};

const dollars=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:4});
function money(n:number){
 return n>0&&n<100000?"<$0.0001":dollars.format(n/1e9);
}
function amount(t:Total){
 if(!t.priced&&(t.pending||t.missing))return t.pending?"待统计":"暂无数据";
 return money(t.nanoUsd);
}
const empty=():Total=>({nanoUsd:0,priced:0,pending:0,missing:0});
function add(t:Total,d:Total){
 t.nanoUsd+=d.nanoUsd;t.priced+=d.priced;t.missing+=d.missing;t.pending+=d.pending;
}
function grouped(rows:Day[],key:(d:Day)=>string){
 const groups=new Map<string,Total>();
 for(const row of rows){
  const k=key(row),t=groups.get(k)??empty();
  add(t,row);groups.set(k,t);
 }
 return groups;
}
export function accountTotals(costs?:Costs){
 const byOwner=grouped(costs?.days||[],d=>d.owner);
 return (owner:string)=>{
  const t=byOwner.get(owner)??empty();
  return amount(t)+(t.priced&&(t.pending||t.missing)?"（部分）":"");
 };
}
export function PaperPrice({nanoUsd,pending,usage}:{nanoUsd?:number|null,pending:boolean,usage?:ApiCost}){
 return <span className="paperPrice">API 预估费用 <b>{nanoUsd==null?pending?"待统计":"暂无数据":money(nanoUsd)}</b>
 {usage&&usage.input!=null&&usage.output!=null&&<span> · 输入 {usage.input.toLocaleString()}（缓存读取 {usage.cached?.toLocaleString()}，写入 {usage.writes?.toLocaleString()}） · 输出 {usage.output.toLocaleString()} tokens</span>}
 </span>
}
export function CostPanel({costs,owner,title}:{costs:Costs,owner?:string,title:string}){
 const [period,change]=useState<"day"|"month">();
 const rows=owner?costs.days.filter(d=>d.owner===owner):costs.days;
 const days=grouped(rows,d=>d.day),months=grouped(rows,d=>d.day.slice(0,7)),total=empty();
 for(const d of rows)add(total,d);
 const metrics:[string,Total][]=[["今日",days.get(costs.today)??empty()],["本月",months.get(costs.today.slice(0,7))??empty()],["累计",total]];
 const entries=period==="day"?days:months;
 return <section className="card costs" aria-label={title}>
  <div className="costHeader">
   <div className="costTitle"><h2><Wallet/><span title={title}>{title}</span></h2><small>美元估算 · 北京时间</small></div>
   <dl>{metrics.map(([label,t])=><div key={label}><dt>{label}</dt><dd>{amount(t)}</dd></div>)}</dl>
   <div className="costTabs">{(["day","month"] as const).map(k=><button key={k} aria-expanded={period===k} onClick={()=>change(k===period?undefined:k)}>{k==="day"?"每日":"每月"}<ChevronDown/></button>)}</div>
  </div>
  {(total.pending+total.missing>0||period)&&<p className="costNote">已统计 {total.priced} 次{total.pending>0&&`，另有 ${total.pending} 次进行中`}{total.missing>0&&`，${total.missing} 次缺少用量数据`}。按提交日期汇总，含已删除论文。实际费用以 OpenAI 账单为准。</p>}
  {period&&(entries.size?<div className="costTable"><table>
   <thead><tr><th>{period==="day"?"日期":"月份"}</th><th>已统计</th><th>待统计</th><th>无数据</th><th>预估费用</th></tr></thead>
   <tbody>{Array.from(entries,([key,t])=><tr key={key}><th>{key}</th><td>{t.priced}</td><td>{t.pending}</td><td>{t.missing}</td><td>{amount(t)}</td></tr>)}</tbody>
  </table></div>:<p className="costNote">暂无检测记录</p>)}
 </section>
}
