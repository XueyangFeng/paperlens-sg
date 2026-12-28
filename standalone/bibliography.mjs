// Only bibliographic fields are queried. Raw manuscript text stays out of requests.
import {doiContinuation} from "../app/doi.mjs";
export function normalize(s=''){
 return s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/<[^>]*>/g,' ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
export const doiOf=(s='')=>s.match(/10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i)?.[0].replace(/[.,;:]+$/,'').replace(/\)$/,v=>s.includes('(')&&s.slice(s.indexOf('10.')).includes('(')?v:'').toLowerCase()||'';
const heading=/^[ \t]*(?:#+\s*)?(?:(?:\d+|[ivx]+)[.、]?\s+)?(?:references(?: and notes)?|bibliography|literature cited|works cited|参\s*考\s*文\s*献)[ \t]*[:：]?[ \t]*$/im;
const numbered=/^(?:\[\s*(\d{1,4})\s*\]|\((\d{1,4})\)|(\d{1,4})[.、)](?=\s|\p{L}))\s*/u;
const yearRe=/\b(?:19|20)\d\d\b/;
const retraction=/\bretract(?:ed|ion|ing)\b|撤稿|撤销发表|已撤回/i;
function parse(raw,n,body){
 raw=raw.slice(0,1800);
 const clean=raw.replace(/(\d)\s*\.\s*(\d)/g,'$1.$2').replace(/(10\.\d{4,9})\s*\/\s*/gi,'$1/').replace(/(\b10\.\d{4,9}\/\S*[-/])\s+/ig,'$1');
 const doi=doiOf(clean),arxiv=clean.match(/arxiv\s*(?:[:：]|\.org\/abs\/)\s*(\d{4}\.\d{4,5}|[a-z-]+\/\d{7})/i)?.[1]||'';
 const line=clean.replace(/(?:https?:\/\/|www\.)\S+|(?:doi\s*:\s*)?10\.\d{4,9}\/\S+|arxiv:\s*\S+/gi,' ').replace(/\s+/g,' ').trim();
 const quote=/[“"「]([^”"」]{5,360})[”"」]/.exec(line);
 const apa=/\(\s*((?:19|20)\d\d)[a-z]?\s*\)\s*[.,:]\s+/i.exec(line);
 const harvard=/^(.{2,240}?)[,.]\s+((?:19|20)\d\d)[a-z]?\.\s+(.+?)\.\s+(.+)$/.exec(line);
 const vancouver=/^([\p{L}’'-]+ [A-Z]{1,4}(?:, [\p{L}’'-]+ [A-Z]{1,4})*(?:, et al)?)\.\s+(.+?)\.\s+(.+)$/u.exec(line);
 const gb=/^(.+?)[.。]\s*(.+?)\s*\[(?:J|C|M|D|EB|R|A)(?:\/OL)?\]/i.exec(line);
 const simple=/^(.{2,240}?)\.\s+(.+?)[.。]\s+(?=\S)/.exec(line.replace(/(\b[A-Z])\.(?=\s+[A-Z][a-z])/g,'$1'));
 let authors='',title='',venue='',strong=true;
 if(quote){authors=line.slice(0,quote.index);title=quote[1];venue=line.slice(quote.index+quote[0].length)}
 else if(vancouver){authors=vancouver[1].split(' ')[0];title=vancouver[2];venue=vancouver[3]}
 else if(harvard){authors=harvard[1];title=harvard[3];venue=harvard[4]}
 else if(gb){authors=gb[1];title=gb[2];venue=line.slice(gb[0].length)}
 else if(apa){
  authors=line.slice(0,apa.index);
  [title,venue]=line.slice(apa.index+apa[0].length).split(/[.。?!]\s+/);
 }else{
  const fields=line.split(/,\s+/);
  let i=0;
  while(i<fields.length-1&&fields[i].length<90&&/^(?:(?:[\p{Lu}][\p{Ll}]?\.\s*-?\s*){1,5}[\p{L}'’.-]+(?:\s+[\p{L}'’.-]+){0,3}|et al\.?)$/u.test(fields[i]))i++;
  if(i){
   authors=fields.slice(0,i).join(', ');
   let end=fields.findIndex((f,j)=>j>i&&/^(?:in:|arxiv|proceedings|vol\.|journal|mach$|ieee|acm |advances in|[A-Z].*\b\d{1,4}\s*\()/i.test(f));
   if(end<0)end=i+1;
   title=fields.slice(i,end).join(', ');venue=fields[end];
   if(!venue&&title.includes('. ')){[title,venue]=title.split('. ');strong=false}
  }else if(simple){authors=simple[1];title=simple[2];venue=line.slice(simple[0].length);strong=false}
  else {title=line.split(/[.。]\s+/)[0];strong=false}
 }
 title=(title||'').replace(/^[\s.,:]+|[.,\s]+$/g,'').replace(/^(?:\[?retracted\]?|撤稿)[ :：]+/i,'').trim();
 const year=Number(apa?.[1]||harvard?.[2]||line.match(/\(((?:19|20)\d\d)\)/)?.[1]||line.match(yearRe)?.[0]||0);
 const first=authors.split(/[,，、&]|\s+and\s+/i)[0].replace(/^(?:[\p{Lu}][\p{Ll}]?\.\s*-?\s*)+/u,'').trim().split(/\s+/).pop()||'';
 venue=(venue||'').replace(/^[\s,.:]+|^(?:in:)\s*/gi,'').split(/[,，]|\s+\d|\(\d/)[0].slice(0,140).trim();
 const hasNotice=retraction.test(raw)||body.some(x=>[...x.matchAll(/\[([\d ,–-]+)\]/g)].some(m=>m[1].split(',').some(p=>{const [a,b]=p.trim().split(/[-–]/).map(Number);return n===a||n>=a&&n<=b}))||title.length>=20&&x.toLowerCase().includes(title.toLowerCase())||first.length>2&&year&&normalize(x).includes(normalize(first))&&x.includes(String(year)));
 return {n,raw:raw.slice(0,1800),title:title.slice(0,340),first,authors:authors.slice(0,400),venue,year,doi,arxiv,hasNotice,strong:strong&&title.length<=340&&!!first&&raw.length<1800};
}
export function extractReferences(text){
 const s=text.normalize('NFKC').replace(/\r\n?/g,'\n').replace(/[ \t]+/g,' ').replace(/^\s*〔第 \d+ 页〕\s*\n[^\n]{1,115}(?=\n \[\d+\])/gm,m=>m.split('\n').at(-1).match(/\b(?:19|20)\d\d\b/)&&!m.includes('[')?'\n':m);
 const h=s.match(heading);
 const block=(h?s.slice(h.index+h[0].length):s).split(/\n\s*(?:appendix(?: [A-Z])?|附录|致谢|acknowledg(?:e)?ments?|author biographies)\s*[:：]?\s*\n/i)[0];
 const lines=block.split('\n').map(x=>x.trim()).filter(x=>x&&!/^〔第 \d+ 页〕$|^\d{1,3}$/.test(x));
 const numberedCount=lines.filter(x=>numbered.test(x)).length;
 const rows=[],warnings=[];
 if(!h&&(!numberedCount||!lines.some(x=>/^\[\s*1\s*\]/.test(x)&&(/10\.\d{4,9}\//.test(x)||yearRe.test(x)||/arxiv/i.test(x)))))return {rows,warnings:['未识别到参考文献区。请检查文字层或单独粘贴书目。']};
 if(!h)lines.splice(0,lines.findLastIndex(x=>/^\[\s*1\s*\]/.test(x)));
 if(!h)warnings.push('未找到书目标题，按文末编号识别，请核对条目范围。');
 let current;
 for(const l of lines){
  if(current&&doiContinuation(current.raw,l)){current.raw+=l;continue}
  const m=numbered.exec(l);
  const start=numberedCount?!!m:(!current||/^.{2,150}?(?:\((?:19|20)\d\d[a-z]?\)|[.,]\s*(?:19|20)\d\d[.,])/.test(l)||/^[\p{Lu}][\p{L}'-]+,\s*[A-Z]\./u.test(l));
  if(start){
   if(rows.length>=300){warnings.push('超过单次 300 条上限，剩余条目未核验。可分批粘贴书目。');break}
   current={n:m?Number(m[1]||m[2]||m[3]):rows.length+1,raw:l.slice(m?.[0].length||0)};
   rows.push(current);
  }else if(current)current.raw=(current.raw.endsWith('-')?current.raw.slice(0,-1):current.raw+' ')+l;
 }
 if(!numberedCount)warnings.push('按作者和年份推断条目边界，请核实条数和题名。');
 else if(rows.some((r,i)=>r.n!==i+1))warnings.push('编号有跳号、重复或从非 1 开始，请核实书目范围。');
 const notes=h?s.slice(0,h.index).replace(/\n/g,' ').split(/[。!?]|\. (?=[A-Z])/).filter(x=>retraction.test(x)).slice(0,150).map(s=>s.slice(0,1500)):[];
 return {rows:rows.map(({raw,n})=>parse(raw,n,notes)),warnings};
}
