import {PDFDocument,PageSizes,rgb,type PDFPage} from 'pdf-lib';
import {unzlibSync} from "fflate";
import fontkit from '@pdf-lib/fontkit';
import type {Report} from './checks';

type Block={text:string,kind?:'section'|'title'|'note'|'rule',tone?:number,chart?:string};
export type PDFReport={documentTitle?:string,report:Report,summary:string,meta:string,counts:{name:string,n:number}[],blocks:Block[]};
const green=rgb(.00,.45,.39),ink=rgb(.09,.15,.21),gray=rgb(.30,.37,.44),line=rgb(.85,.89,.9);
const palette=[rgb(.72,.18,.21),rgb(.70,.28,.05),rgb(.54,.36,.01),green,gray];
const [W,H]=PageSizes.A4,L=39,R=W-L,bodyWidth=R-L;
// Decompress each bundled WOFF table once. Reading compressed glyphs on demand
// otherwise reinflates the CJK outline table thousands of times for a long report.
function unpackFont(input:ArrayBuffer){
 const src=new DataView(input);
 if(src.getUint32(0)!==0x774f4646)throw Error("Invalid report font");
 const bytes=new Uint8Array(src.getUint32(16)),out=new DataView(bytes.buffer);
 const n=src.getUint16(12),exp=Math.floor(Math.log2(n)),search=16*(2**exp);
 out.setUint32(0,src.getUint32(4));out.setUint16(4,n);
 out.setUint16(6,search);out.setUint16(8,exp);out.setUint16(10,n*16-search);
 let offset=12+16*n;
 for(let i=0;i<n;i++){
  const p=44+20*i,q=12+16*i,compressed=src.getUint32(p+8),size=src.getUint32(p+12);
  const part=new Uint8Array(input,src.getUint32(p+4),compressed);
  out.setUint32(q,src.getUint32(p));out.setUint32(q+4,src.getUint32(p+16));
  out.setUint32(q+8,offset);out.setUint32(q+12,size);
  bytes.set(compressed===size?part:unzlibSync(part),offset);
  offset+=Math.ceil(size/4)*4;
 }
 return bytes;
}

export async function renderPDF({report,summary,meta,counts,blocks,documentTitle}:PDFReport,fontBytes:ArrayBuffer){
 const doc=await PDFDocument.create();
 doc.setTitle(report.title+" · "+(documentTitle||"学术诚信检测报告"));
 doc.setAuthor('PaperLens');

 const data=unpackFont(fontBytes);

 const face=fontkit.create(data),widths=new Map<string,number>();
 doc.registerFontkit(fontkit);
 const font=await doc.embedFont(data,{subset:false});
 // Keep text selectable. Only characters outside the embedded Chinese font
 // (e.g. specialist mathematical notation) need the browser's fallback font.
 const fallback=new Map<string,Awaited<ReturnType<typeof doc.embedPng>>>();
 if(typeof document!=="undefined"){
 const special=[...new Set(blocks.map(x=>x.text).concat([report.title,summary,meta]).join(''))].filter(c=>c>' '&&!face.hasGlyphForCodePoint(c.codePointAt(0)!));
 const canvas=document.createElement('canvas');canvas.height=88;
 const ctx=canvas.getContext('2d')!;
 for(const ch of special.slice(0,512)){
  ctx.font='52px sans-serif';const width=Math.ceil(ctx.measureText(ch).width)+6;
  canvas.width=width;ctx.font='52px sans-serif';ctx.fillStyle='#1b3445';ctx.fillText(ch,3,61);
  widths.set(ch,width/52);fallback.set(ch,await doc.embedPng(canvas.toDataURL()));
 }
 }
 function unit(c:string){
  if(!widths.has(c))widths.set(c,face.glyphForCodePoint(c.codePointAt(0)!).advanceWidth/face.unitsPerEm);
  return widths.get(c)!;
 }
 let page:PDFPage,y=0,chapter=documentTitle?"签署记录":"检测概览";
 function put(text:string,x:number,top:number,size:number,color=ink){
  let buf='',dx=x;
  function flush(){
   if(buf)page.drawText(buf,{x:dx,y:H-top,font,size,color});
   dx=x;buf='';
  }
  for(const c of text){
   const img=fallback.get(c);
   if(img){flush();page.drawImage(img,{x,y:H-top-27*size/52,width:unit(c)*size,height:88*size/52});x+=unit(c)*size;dx=x}
   else{buf+=c;x+=unit(c)*size}
  }
  flush();
 }
 function rule(top:number){page.drawLine({start:{x:L,y:H-top},end:{x:R,y:H-top},thickness:.7,color:line})}
 function add(){
  page=doc.addPage(PageSizes.A4);y=75;
  put('PaperLens',L,38,14,green);put(documentTitle||"学术诚信检测报告",L+85,38,10,gray);put(chapter,R-140,38,10,green);rule(51);
 }
 function need(n:number){if(y+n>H-56)add()}
 function paragraph(s:string,size:number,color=ink,gap=6){
  const step=size*1.62;
  for(const raw of s.split('\n')){
   let acc='',width=0;
   const emit=()=>{need(step);put(acc.trimEnd(),L,y,size,color);acc='';width=0;y+=step};
   for(const token of raw.replace(/[\u0000-\u001f\u007f\u200b\ufeff]/g,' ').match(/[a-zA-Z0-9_]+|./gu)||[]){
    const w=[...token].reduce((n,c)=>n+unit(c)*size,0);
    if(width&&width+w>bodyWidth&&w<=bodyWidth)emit();
    for(const c of token){
     const d=unit(c)*size;
     if(width+d>bodyWidth)emit();
     if(!width&&c===' ')continue;
     acc+=c;width+=d
    }
   }
   if(acc)emit();
  }
  y+=gap;
 }
 add();y=90;
 paragraph(report.title,19,ink,6);paragraph(meta,9,gray,13);
 const col=bodyWidth/Math.max(1,counts.length);
 for(const [i,c] of counts.entries()){
  const x=L+i*col,color=palette[i];
  page!.drawRectangle({x,y:H-y-42,width:col-4,height:54,color,opacity:.07});
  put(c.name,x+9,y+5,9,color);put(String(c.n)+' 项',x+9,y+29,14,color);
 }
 if(counts.length)y+=68;
 paragraph(summary,12,green);
 for(const [i,b] of blocks.entries()){
  if(typeof document!=="undefined"&&i%75===0)await new Promise(resolve=>setTimeout(resolve,0));
  if(b.kind==='section'){
   chapter=b.text;
   if(y>H-200)add();else{rule(y);y+=26}
   paragraph(b.text,14,green,7);
  }else if(b.chart){
   let jpeg;
   if(typeof document==="undefined"){
    if(!b.chart.startsWith("data:image/jpeg;base64,"))throw Error("Invalid chart");
    jpeg=await doc.embedJpg(b.chart);
   }else{
   const img=new URL(b.chart,location.href);
   if(img.origin!==location.origin||img.pathname!=='/api/papers')throw Error('原图地址不正确。');
   const res=await fetch(img,{cache:'no-store'});
   if(!res.ok)throw Error('无法取得报告原图，请刷新后重试。');
   jpeg=await doc.embedJpg(await res.arrayBuffer());
   }
   const scale=Math.min(bodyWidth/jpeg.width,340/jpeg.height);
   const w=jpeg.width*scale,h=jpeg.height*scale;
   need(h+54);page!.drawImage(jpeg,{x:(W-w)/2,y:H-y-h,width:w,height:h});
   y+=h+16;paragraph(b.text,9,gray);
  }else if(b.kind==='title'){
   need(58);y+=4;paragraph(b.text,11.5,palette[b.tone??3]||ink,3);
  }else if(b.kind==='rule'){
   need(44);paragraph(b.text,10,green,1);
  }else if(b.text)paragraph(b.text,b.kind==='note'?9:10,b.kind==='note'?gray:ink,5);
 }
 const pages=doc.getPages();
 for(const [i,p] of pages.entries()){
  page=p;rule(H-43);put(documentTitle?"本承诺书仅对应本次提交的论文版本。":"仅供复核，不能单独据此认定学术不端。",L,H-26,8,gray);
  put((i+1)+'  /  '+pages.length,R-52,H-26,9,gray);
 }
 return doc.save();
}
