import type {Report,Finding} from './checks';

export const types={
 retracted:['撤稿未说明','high','数据库标明已撤稿，文中没找到说明。要看引用时是否已经撤稿。'],
 suspect:['疑似虚构','high','多个数据库都没找到。也可能是数据库没收录，或文献名称写错了。'],
 doi:['DOI 不匹配','medium','按论文给的 DOI 找到的是另一篇文章，可能贴错了编号。'],
 metadata:['书目信息有误','low','已找到相关记录，但作者、年份、刊名或编号不一致。'],
 ok:['信息一致','clean','题名、第一作者和能查到的年份或编号对得上。'],
 unknown:['无法确认','muted','找到的记录太少，或版本不同，暂时看不出是否引用正确。']
} as const;
export type Kind=keyof typeof types;
export const kinds=Object.keys(types) as Kind[];
type Evidence={source:string,method:string,count:number,error?:string,best?:{title:string,author:string,year:number,venue:string,url:string,doi:string,sim:number,retracted:boolean,authorOK:boolean,yearOK:boolean}};
type Ref={n:number,raw:string,title:string,first:string,year:number,doi:string,arxiv:string,status?:Kind,reason?:string,doiOK?:boolean,conflict?:boolean,evidence?:Evidence[]};
export type Citations={stamp?:number,owner:boolean,state:'absent'|'done'|'running'|'failed'|'cancelled',rows:Ref[],warnings:string[]};
export const evidenceText=(x:Evidence)=>{
 const b=x.best;
 return [x.source+' · '+x.method,x.error||(b?['候选 '+x.count+' 条 · 最接近的记录',b.title,b.author,b.year||'',b.venue,b.doi,'题名相似度 '+Math.round(b.sim*100)+'%',b.authorOK?'第一作者一致':'第一作者未对齐',b.retracted?'已标记撤稿':''].filter(Boolean).join(' · '):'未检索到记录')].join('　')
};
export const citeScope='检索 Crossref、OpenAlex、Semantic Scholar、DBLP、arXiv、PubMed、Europe PMC 和 DataCite。按题名、第一作者、年份和标识符比对，部分记录可比刊名。相似度按去标点后相邻字符对的重合度计算。数据库可能共享记录。未逐一核对全部合作者、页码及引文原意。未命中不能证明虚构，未见撤稿标记也不保证从未撤稿。';
export const citationText=(c?:Citations)=>!c||c.state==='absent'?[]:[
 '虚假引用专项核验 · 已处理 '+c.rows.filter(x=>x.status).length+' / '+c.rows.length+' 条 · '+new Date(c.stamp!).toLocaleString('zh-CN'),
 citeScope,...c.warnings,...kinds.map(k=>types[k][0]+' '+c.rows.filter(x=>x.status===k).length+' 条　'+types[k][2]),
 ...c.rows.flatMap(x=>['','['+x.n+'] '+x.raw,x.status?types[x.status][0]+'　'+x.reason:'未取得核验结果',...(x.evidence||[]).map(y=>evidenceText(y)+' '+(y.best?.url||''))])
];
// Reference counts are distinct from checks. One check may have many supporting records.
export function withCitations(r:Report,c?:Citations):Report{
 if(!c?.rows.length||c.state==='absent')return r;
 const findings=[...r.findings],basis={...r.basis},verified:string[]=[];
 const done=c.state==='done',all=c.rows,matched=all.filter(x=>x.status==='ok');
 const complete=done&&!c.warnings.length;
 const ids=all.filter(x=>x.doi);
 if(complete&&ids.length&&ids.every(x=>x.doiOK))verified.push('J09');
 if(complete&&matched.length===all.length)verified.push('J10');
 for(const k of ['J09','J10','J11']){
  const desc=k==='J09'?'识别出 '+ids.length+' 个原 DOI，其中 '+ids.filter(x=>x.doiOK).length+' 个核对一致。未标 DOI 的条目按题名核验。':k==='J10'?'识别 '+all.length+' 条书目，'+matched.length+' 条信息一致，'+all.filter(x=>x.status==='unknown').length+' 条无法确认。':'已查匹配记录的撤稿标记。更正和关注声明覆盖不完整，不能据此排除。';
  basis[k]='书目联网核验 · '+desc+' 详见虚假引用专项核验。'+(basis[k]?'\n原稿预审记录（联网前） · '+basis[k]:'');
 }
 for(const x of all){
  if(!x.status||['ok','unknown'].includes(x.status))continue;
  const k=x.status;
  const f:Finding={code:k==='doi'?'J09':k==='retracted'?'J11':'J10',category:types[k][0],where:'参考文献 ['+x.n+']',evidence:x.raw,reason:x.reason,
   corroboration:(x.evidence||[]).filter(y=>!y.error).map(evidenceText).join('\n'),alternative:types[k][2],
   impact:k==='metadata'?'影响索引定位，需核实著录版本。':'可能影响引文可靠性，尚不能据此认定编造或推翻结论。',
   advice:'查看专项核验中的原始记录链接，核对出版社目录、版本和引用语境。',priority:k==='metadata'?'信息提示':'建议复核'};
  findings.push(f);
  if(x.conflict)findings.push({...f,code:'J09',category:'DOI 不匹配'});
 }
 return {...r,findings,basis,verified};
}
