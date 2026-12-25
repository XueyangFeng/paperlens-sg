import {normalize} from './bibliography.mjs';
const compact=s=>normalize(s).replaceAll(' ','');
function similarity(a,b){
 a=compact(a);b=compact(b);
 if(!a||!b)return 0;
 if(a===b)return 1;
 const pairs=s=>new Set(Array.from(s.slice(1),(_,i)=>s.slice(i,i+2)));
 const x=pairs(a),y=pairs(b);
 return 2*[...x].filter(p=>y.has(p)).length/(x.size+y.size||1)
}
function venueClash(a,b){
 if(!a||!b||/preprint|arxiv|proceedings|^in\b|conference|university|\d/i.test(a+b))return false;
 const x=normalize(a),y=normalize(b);
 if(!x||!y||x.includes(y)||y.includes(x)||x.length<6||y.length<6)return false;
 const significant=s=>s.split(' ').filter(w=>w.length>3&&!['journal','transactions','international','letters','research'].includes(w));
 const p=significant(x),q=significant(y);
 return p.length>0&&q.length>0&&!p.some(w=>q.some(t=>w.startsWith(t)||t.startsWith(w)))&&!/[.]/.test(a)
}
function candidate(r,x){
 const sim=similarity(r.title,x.title),name=normalize(r.first);
 const author=!!name&&(normalize(x.author).split(' ').includes(name)||compact(x.author).includes(compact(name))&&(/[\u3400-\u9fff]/.test(name)||name.length>=5));
 const year=!!r.year&&r.year===x.year,id=!!r.doi&&r.doi===x.doi;
 const exact=sim>=.985;
 const score=sim*100+Number(author)*12+Number(year)*5+Number(id)*5;
 return {...x,sim,score,authorOK:author,yearOK:year,id,exact}
}
export function decide(r,results){
 const evidence=results.map(({records,...info})=>{
  const x=records.map(x=>candidate(r,x)).sort((a,b)=>b.score-a.score)[0];
  return {...info,count:records.length,best:x};
 });
 const finish=(status,reason,extra={})=>({...r,status,reason,evidence,...extra});
 const direct=evidence.filter(e=>e.method==='DOI'&&e.best?.id);
 const doiWrong=direct.find(e=>e.best.sim<.53);
 const byTitle=evidence.filter(e=>e.method==='题名'&&!e.error);
 const hits=evidence.filter(e=>e.best&&(e.best.exact||e.best.sim>=.935&&e.best.authorOK&&(e.best.yearOK||e.best.id)));
 const matched=hits.filter(e=>e.best.authorOK);
 const ref=matched[0]?.best||hits[0]?.best;
 const sources=a=>new Set(a.map(x=>x.source)).size;
 const checked=byTitle.length;
 const meta={doiOK:direct.some(e=>e.best.exact&&e.best.authorOK),checked};
 const no=(why)=>finish('unknown',why,meta);
 if(!r.title||!r.first||normalize(r.title).length<4)return no('没能从这条书目里分清作者和题名，请核对原文。');
 const conflict=doiWrong&&r.strong&&!direct.some(e=>e.best.sim>=.75);
 const retracted=hits.find(e=>e.best.retracted&&(e.best.id||e.best.authorOK&&(!r.year||e.best.yearOK||matched.some(f=>f.best.doi&&f.best.doi===e.best.doi&&f.best.yearOK))));
 const notice=retracted&&r.hasNotice?'已找到撤稿标记，稿件有相关说明，请核实引用目的。':'';
 if(retracted&&!r.hasNotice)return finish('retracted',retracted.source+' 对匹配记录标注撤稿。在书目和已识别的引用语境中未见撤稿说明，请核对撤稿日期是否早于本文及引用用途。'+(conflict?'另有 DOI 与题名冲突。':''),{...meta,conflict:!!conflict});
 if(conflict)return finish('doi',doiWrong.source+' 解析原 DOI 后返回《'+doiWrong.best.title+'》，与所列题名相似度仅 '+Math.round(100*doiWrong.best.sim)+'%。请核查 DOI 是否误贴或指向不同版本。'+notice,meta);
 if(notice)return no(notice);
 if(!r.strong)return no('条目格式或作者分隔不明确，请先确认提取的题名和作者。');
 const unresolvedDOI=r.doi&&!direct.length;
 if(unresolvedDOI&&ref)return no('原 DOI 未获有效解析。即使检索到相近题名，也不能确认标识符正确。');
 if(r.doi&&!meta.doiOK&&direct.some(e=>!e.best.exact))return no('DOI 对应的题名有差异，尚无法排除译名、副标题或版本差异。');
 if(evidence.some(e=>e.method==='arXiv ID'&&e.best&&e.best.sim<.65))return finish('metadata','arXiv 编号对应的题名明显不同，请检查编号及预印本版本。',meta);
 if(ref){
  const wrongAuthor=!matched.length&&hits.filter(e=>e.best.author&&e.best.yearOK).length>=2;
  const yearDiff=r.year&&matched.length&&!matched.some(e=>e.best.yearOK)&&matched.filter(e=>e.best.year&&Math.abs(e.best.year-r.year)>1).length>=2;
  const venues=matched.filter(e=>e.best.venue&&!/arxiv|preprint/i.test(e.best.venue));
  const journalDiff=venues.length>=2&&venues.every(e=>venueClash(r.venue,e.best.venue));
  const diff=[wrongAuthor?'第一作者与原文的 '+r.first+' 不符':null,yearDiff?'出版年与所列 '+r.year+' 年相差超过一年':null,journalDiff?'刊名与所列 '+r.venue+' 不符':null].filter(Boolean);
  if(diff.length&&(matched.length||compact(r.title).length>22))return finish('metadata','有 '+sources(hits)+' 个来源命中题名，'+diff.join('，')+'。请排除同名论文、译名和版本差异。',meta);
  if(!matched.length)return no('有同名或近似题名，但第一作者未能核实，不能认定同一篇论文。');
  if(r.year&&!matched.some(e=>e.best.yearOK))return no('题名和第一作者吻合，出版年份未对齐，可能存在在线版与正式版差异。');
  if(r.arxiv&&!matched.some(e=>e.method==='arXiv ID'||e.best.doi?.endsWith(r.arxiv)))return no('找到同题记录，未能核实所列 arXiv 编号。');
  if(sources(matched)<2&&!meta.doiOK&&!matched.some(e=>e.method==='arXiv ID'))return no('仅有一个来源匹配题名和作者，缺少第二来源或标识符佐证。');
  if(!r.year&&!r.arxiv&&!r.doi)return no('题名和第一作者匹配，但缺少年份和标识符，无法区分版本。');
  if(r.year&&r.year>new Date().getFullYear()+1)return no('出版日期在未来，请核实是否为预发表记录。');
  return finish('ok',sources(matched)+' 个来源匹配题名和第一作者'+(r.year?'，有记录与所列年份一致':'')+(meta.doiOK?'，原 DOI 匹配':'')+(r.arxiv?'，arXiv 编号匹配':'')+'。仅限已核字段。',meta)
 }
 const broad=['Crossref','OpenAlex','Semantic Scholar'].filter(s=>byTitle.some(e=>e.source===s));
 const eligible=checked>=3&&broad.length>=2&&r.year>=1995&&r.year<new Date().getFullYear()&&compact(r.title).length>=24&&r.venue.length>=3&&!r.arxiv&&!/[\u3400-\u9fff]|thesis|books?|university|press|handbook|出版社|预印本|学位/i.test(r.raw)&&/\b(?:journal|transactions|proceedings|conference|nature|science|ieee|acm)\b/i.test(r.venue);
 if(eligible&&(!unresolvedDOI||evidence.filter(e=>e.method==="DOI"&&e.error==="接口返回 404").length>=2)&&r.year<=new Date().getFullYear()-2&&!evidence.some(e=>e.best?.sim>=.65||e.best?.id))return finish('suspect',checked+' 个题名检索源返回有效结果，均未找到足够接近的记录。请核对题名是否拼接、期刊目录和原文。索引覆盖不足或著录错误也可能造成漏检，不能据此认定虚构。',meta);
 return no(checked?'已检索 '+checked+' 个来源，未得到可靠匹配。近似题名、不同版本或收录范围均可能影响结果。':'缺少有效题名查询结果，服务受限或题名不可用，不据此判断真伪。');
}
