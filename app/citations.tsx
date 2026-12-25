import {useEffect,useState} from 'react';
import {ChevronDown,BookOpenCheck,Search} from 'lucide-react';
import {extract} from './read';
import {type Citations,kinds,types,evidenceText,citeScope} from './citation-report';

export function useCitations(id?:string){
 const [data,set]=useState<Citations>(),[error,fail]=useState(''),[busy,setBusy]=useState(''),[rev,refresh]=useState(0);
 const url='/api/citations?admin=1&id='+id;
 useEffect(()=>{
  if(!id)return;
  let live=true,timer:ReturnType<typeof setTimeout>;
  async function load(){
   try{
    const res=await fetch(url,{cache:'no-store'});
    if(!res.ok)throw Error();
    const a=await res.json() as Citations&{error?:string};
    if(!live)return;
    set(a);fail('');
    if(a.state==='running')timer=setTimeout(load,4200);
   }catch{if(live)fail('暂时无法读取书目记录。')}
  }
  void load();return ()=>{live=false;clearTimeout(timer)};
 },[id,url,rev]);
 async function start(){
  if(!id||!confirm('将向学术数据库发送原稿书目中提取的题名、DOI 或 arXiv 编号。核验结果会保存到这份报告，是否继续？'))return;
  try{
   fail('');setBusy('读取原稿');
   const src=await fetch('/api/papers?source=1&id='+id);
   if(!src.ok)throw Error('原稿读取失败。');
   const ext=src.headers.get('Content-Disposition')?.match(/\.(pdf|docx|md|txt)$/i)?.[1];
   if(!ext)throw Error('无法识别原稿格式。');
   const {text}=await extract(new File([await src.blob()],'paper.'+ext),setBusy);
   const res=await fetch(url,{method:'POST',headers:{'X-Paperlens':'1','Content-Type':'text/plain'},body:text});
   const a=await res.json() as Citations&{error?:string};if(!res.ok)throw Error(a.error);
   set(a);refresh(n=>n+1);
  }catch(e){fail(e instanceof Error?e.message:'书目核验失败。')}finally{setBusy('')}
 }
 return {data,busy,error,start,reload:()=>refresh(n=>n+1)}
}

export function CitationPanel({job}:{job:ReturnType<typeof useCitations>}){
 const {data:c,error,start,busy,reload}=job;
 const [filter,choose]=useState(''),[q,search]=useState(''),[show,toggle]=useState(false);
 const rows=c?.rows||[],done=rows.filter(x=>x.status).length;
 const visible=rows.filter(x=>(!filter||filter===x.status)&&('['+x.n+'] '+x.raw).toLowerCase().includes(q.toLowerCase().trim()));
 const providers=[...new Set(rows.flatMap(x=>x.evidence?.map(e=>e.source)||[]))];
 const alert=rows.filter(x=>x.status&&['retracted','suspect','metadata','doi'].includes(x.status)).length;
 return <section className="card citePanel screen">
 <div className="between"><h2><BookOpenCheck/> 虚假引用专项核验</h2>
 {c?.owner&&c.state!=='running'&&<button className="outline" disabled={!!busy} onClick={start}>{busy||(rows.length?'重新核验引用':'核验参考文献')}</button>}</div>
 {error&&<p>{error} <button className="link" onClick={reload}>重新读取</button></p>}
 {!c&&!error&&<p>正在读取书目记录…</p>}
 {c?.state==='absent'&&<p>这份历史报告没有逐篇联网记录。{c.owner?'可单独核验参考文献，无需重跑全文。':'论文所有者可以在原报告中启动核验。'}</p>}
 {c?.state==='cancelled'&&<p>引用核验已取消，保留已查到的记录。</p>}
 {c?.state==='failed'&&<p>本次书目核验中断，未完成的条目没有计为通过。</p>}
 {c?.warnings.map(w=><p key={w}>{w}</p>)}
 {!!rows.length&&<>
 <p>已处理 {done} / {rows.length} 条 · {alert} 条出现异常 · {rows.filter(x=>x.status==="unknown").length} 条无法确认 · {new Date(c!.stamp!).toLocaleString('zh-CN')}　这里按文献计数，异常归入 J09、J10、J11，不重复增加检查项。</p>
 {c?.state==='running'&&<progress value={done} max={rows.length}/>}
 <div className="citeStats">{kinds.map(k=><button key={k} className={types[k][1]} aria-pressed={show&&filter===k} onClick={()=>{toggle(true);choose(k);search('')}}>
 <strong>{types[k][0]}　{rows.filter(x=>x.status===k).length}</strong><small>{types[k][2]}</small></button>)}</div>
 <div className="between"><button className="link" aria-expanded={show} onClick={()=>{toggle(!show);choose('');search('')}}>{show?'收起书目':'查看全部 '+rows.length+' 条参考文献'} <ChevronDown/></button>
 <small>红色提示需要优先核实。搜不到一篇文献，不能证明它是编造的。</small></div>
 {show&&<>
 <p>{citeScope}</p>
 <p>各库有效返回条数（含未命中）　{providers.map(s=>s+' '+rows.filter(x=>x.evidence?.some(e=>e.source===s&&!e.error)).length+'/'+done).join('　')}</p>
 <div className="tools"><label className="search"><Search/><input value={q} placeholder="输入题名、作者、编号或 DOI" onChange={e=>search(e.target.value)}/></label>
 <select aria-label="按文献结果筛选" value={filter} onChange={e=>choose(e.target.value)}><option value="">全部文献</option>{kinds.map(k=><option value={k} key={k}>{types[k][0]}</option>)}</select></div>
 {!visible.length&&<p>没有符合条件的条目。</p>}
 {visible.map((x,i)=><details key={x.n+'-'+i+'-'+filter+'-'+q}><summary>
 <span className={'tag '+(x.status?types[x.status][1]:'muted')}>{x.status?types[x.status][0]:'检索中'}</span>
 <span>[{x.n}] {x.title||x.raw}</span><ChevronDown/></summary>
 <p><b>论文原文　</b>{x.raw}</p><p><b>判断理由　</b>{x.reason||'尚未取得结果'}</p>
 {x.evidence?.map(e=><p key={e.source+e.method} className="citeSource">{evidenceText(e)} {e.best?.url&&<a href={e.best.url} target="_blank" rel="noreferrer">查看候选原记录 ↗</a>}</p>)}
 </details>)}
 </>}
 </>}
 </section>
}
