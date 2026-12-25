import {normalize,doiOf} from './bibliography.mjs';
const intervals={DataCite:800,Crossref:650,OpenAlex:450,'Semantic Scholar':1200,DBLP:1150,arXiv:3200,PubMed:410,'Europe PMC':500};
const last={},cool={},queues={};
const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
const env=process.env;
function get(source,base,query={},xml=false){
 const run=async()=>{
  const wait=(last[source]||0)+intervals[source]-Date.now();if(wait>0)await sleep(wait);
  if(cool[source]>Date.now())throw Error('服务限流或暂不可用，暂停请求');
  last[source]=Date.now();
  const url=new URL(base),headers={'User-Agent':'PaperLens/1.0 (https://47.237.162.135/)'};
  for(const [k,v] of Object.entries(query))url.searchParams.set(k,v);
  if(source==='OpenAlex'&&env.OPENALEX_API_KEY)url.searchParams.set('api_key',env.OPENALEX_API_KEY);
  if(source==='Semantic Scholar'&&env.SEMANTIC_SCHOLAR_API_KEY)headers['x-api-key']=env.SEMANTIC_SCHOLAR_API_KEY;
  const res=await fetch(url,{headers,signal:AbortSignal.timeout(11500),redirect:'error'});
  if(!res.ok){
   await res.body?.cancel();
   if([401,403,429,503].includes(res.status))cool[source]=Date.now()+1000*Math.max(60,Number(res.headers.get('retry-after'))||0);
   throw Error(res.status===429?'请求受限 (429)':'接口返回 '+res.status)
  }
  const data=await res.text();
  if(xml)return data;
  if(!data.trimStart().startsWith('{')){cool[source]=Date.now()+60000;throw Error('未返回文献数据')}
  return JSON.parse(data);
 };
 const next=(queues[source]||Promise.resolve()).then(run);
 queues[source]=next.catch(()=>{});
 return next;
}
const decode=s=>String(s||'').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/\s+/g,' ').trim();
const arr=x=>Array.isArray(x)?x:x?[x]:[];
function record(title,author,year,venue,doi,url,retracted=false){
 const id=doiOf(doi||'');
 return {title:decode(title).slice(0,420),author:decode(author).slice(0,100),year:Number(String(year||'').match(/(?:19|20)\d\d/)?.[0])||0,venue:decode(venue).slice(0,170),doi:id,url:id?'https://doi.org/'+id:/^https?:\/\//.test(url||'')?url:'',retracted:!!retracted}
}
const cross=x=>record(x.title?.[0],x.author?.[0]?.family,x.published?.['date-parts']?.[0]?.[0],x['container-title']?.[0],x.DOI,x.URL,x['updated-by']?.some(y=>y.type==='retraction'));
const alex=x=>record(x.title,x.authorships?.[0]?.author?.display_name,x.publication_year,x.primary_location?.source?.display_name,x.doi,x.id,x.is_retracted);
const crossUrl='https://api.crossref.org/works',alexUrl='https://api.openalex.org/works';
const select='id,doi,title,authorships,publication_year,primary_location,is_retracted';
const pub='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
const adapters={
 Crossref:async t=>(await get('Crossref',crossUrl,{'query.title':t,rows:5})).message.items.map(cross),
 OpenAlex:async t=>(await get('OpenAlex',alexUrl,{filter:'title.search:'+t,per_page:5,select})).results.map(alex),
 'Semantic Scholar':async t=>(await get('Semantic Scholar','https://api.semanticscholar.org/graph/v1/paper/search',{query:t,fields:'title,authors,year,venue,externalIds',limit:5})).data.map(x=>record(x.title,x.authors?.[0]?.name,x.year,x.venue,x.externalIds?.DOI,'https://www.semanticscholar.org/paper/'+x.paperId)),
 DBLP:async t=>{
  const result=(await get('DBLP','https://api.dblp.org/v1/search/publ/api',{q:t,h:5,format:'json'})).result;
  if(result.status['@code']!='200'||!result.hits)throw Error();
  return arr(result.hits.hit).map(({info:x})=>{
   const a=arr(x.authors?.author)[0];
   return record(x.title,a?.text||a,x.year,x.venue,x.doi,x.url)
  })
 },
 arXiv:async(t,r)=>{
  const feed=await get('arXiv','https://export.arxiv.org/api/query',r.arxiv?{id_list:r.arxiv}:{search_query:'ti:"'+t+'"',max_results:5},true);
  if(!feed.includes('</feed>')||!feed.includes('totalResults')||/<title>\s*Error/i.test(feed))throw Error();
  return [...feed.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([,s])=>{
   const field=name=>s.match(new RegExp('<'+name+'(?: [^>]*)?>([\\s\\S]*?)</'+name+'>'))?.[1];
   return record(field('title'),field('name'),field('published'),'arXiv',field('arxiv:doi'),field('id')?.replace('http:','https:'))
  })
 },
 PubMed:async t=>{
  const q={db:'pubmed',retmode:'json',tool:'PaperLens'};
  const a=(await get('PubMed',pub+'esearch.fcgi',{...q,term:'"'+t+'"[Title]',retmax:4})).esearchresult;
  if(!a.idlist.length){if(a.errorlist?.fieldsnotfound?.length)throw Error();return []}
  const data=(await get('PubMed',pub+'esummary.fcgi',{...q,id:a.idlist.join(',')})).result;
  return data.uids.map(uid=>{
   const x=data[uid];
   return record(x.title,x.authors?.[0]?.name,x.pubdate,x.fulljournalname,x.articleids?.find(v=>v.idtype==='doi')?.value,'https://pubmed.ncbi.nlm.nih.gov/'+uid+'/',x.pubtype?.includes('Retracted Publication'))
  })
 },
 'Europe PMC':async t=>{
  const a=await get('Europe PMC','https://www.ebi.ac.uk/europepmc/webservices/rest/search',{query:'TITLE:"'+t+'"',format:'json',pageSize:5});
  return a.resultList.result.map(x=>record(x.title,x.authorString?.split(',')[0],x.pubYear,x.journalTitle,x.doi,'https://europepmc.org/article/'+x.source+'/'+x.id,/\bretracted publication\b/i.test(x.pubType||'')))
 }
};
export const providers=Object.keys(adapters);
async function probe(source,method,call){
 try{
  const records=await call();
  if(!Array.isArray(records)||records.some(x=>!x.title))throw Error();
  return {source,method,records}
 }catch(e){
  if(e.name==="TimeoutError")cool[source]=Date.now()+60000;
  const error=e.name==='TimeoutError'?'请求超时':/^(服务限流|请求受限|接口返回|未返回文献)/.test(e.message)?e.message:'网络异常或响应格式无效';
  return {source,method,error,records:[]}
 }
}
export async function search(r,only){
 const t=normalize(r.title).slice(0,265);
 const jobs=[];
 if(t.length>=4&&r.first&&!/@|https?:|www\./i.test(r.title)){
  for(const [s,fn] of Object.entries(adapters))if(!only||only===s)jobs.push(probe(s,s==='arXiv'&&r.arxiv?'arXiv ID':'题名',()=>fn(t,r)))
 }
 if((r.arxiv||r.doi)&&(!only||only==='DataCite')){
  const id=r.doi||'10.48550/arxiv.'+r.arxiv;
  jobs.push(probe('DataCite',r.doi?'DOI':'arXiv ID',async()=>{
   const x=(await get('DataCite','https://api.datacite.org/dois/'+id.split('/').map(encodeURIComponent).join('/'))).data.attributes;
   return [record(x.titles[0].title,x.creators[0]?.familyName||x.creators[0]?.name,x.publicationYear,x.publisher,x.doi,x.url)];
  }));
 }
 if(r.doi&&!only){
  jobs.push(probe('Crossref','DOI',async()=>[cross((await get('Crossref',crossUrl+'/'+encodeURIComponent(r.doi))).message)]));
  jobs.push(probe('OpenAlex','DOI',async()=>[alex(await get('OpenAlex',alexUrl+'/https://doi.org/'+r.doi,{select}))]));
 }
 return Promise.all(jobs)
}
