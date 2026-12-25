import {unzipSync,strFromU8} from 'fflate';
export type Input={name:string,text:string,images:{loc:string,key:string}[],curves:{loc:string,v:number[]}[],notes:string[]};
export const plain=(text:string,name="粘贴文本"):Input=>({name,text,images:[],curves:[],notes:[]});
export async function extract(file:File,progress:(s:string)=>void){
 const t=plain("",file.name),ext=file.name.split('.').pop()?.toLowerCase();
 if(file.size>15*1024**2)throw Error("单个文件不能超过 15 MB");
 const bytes=new Uint8Array(await file.arrayBuffer());
 async function hash(data:Uint8Array,loc:string,raw=false){
  const key=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new Uint8Array(data)))).join(".");
  if(t.images.length<300)t.images.push({loc:loc.slice(0,290),key:(raw?"raw:":"")+key});
 }
 if(ext==="pdf"){
  const pdf=await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc=(await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const doc=await pdf.getDocument({data:bytes,isEvalSupported:false,maxImageSize:12000000}).promise;
  try{
   if(doc.numPages>160)throw Error("PDF 最多支持 160 页，请拆分后重试");
   let empty=0,skipped=0;
   for(let i=1;i<=doc.numPages;i++){
    progress("解析 PDF · "+i+" / "+doc.numPages);
    const p=await doc.getPage(i),loc="第 "+i+" 页";
    const items=(await p.getTextContent()).items;
    let last=NaN,lines="";
    for(const item of items)if('str' in item){
     const y=item.transform[5];
     lines+=(Math.abs(last-y)>3?"\n":" ")+item.str;
     last=y;
    }
    if(lines.trim().length<15)empty++;
    t.text+="\n〔"+loc+"〕\n"+lines.trim()+"\n";
    try{
     const ops=await p.getOperatorList();
     for(let j=0;j<ops.fnArray.length;j++){
      const op=ops.fnArray[j],a=ops.argsArray[j];
      if(op===pdf.OPS.constructPath){
       const path=a[1]?.[0];
       if(!path||path.length<36)continue;
       let v:number[]=[],prev=-Infinity;
       const collect=()=>{if(v.length>=12&&t.curves.length<300)t.curves.push({loc:loc+" · 路径 "+(j+1),v});v=[];prev=-Infinity};
       for(let k=0;k<path.length;){
        const cmd=path[k++];if(cmd===0)collect();
        if(cmd>1){collect();k+=cmd===2?6:cmd===3?4:0;continue}
        const x=path[k++],y=path[k++];
        if(x<=prev)collect();
        prev=x;v.push(y);
       }
       collect();
      }else if(op===pdf.OPS.paintImageXObject||op===pdf.OPS.paintInlineImageXObject){
       const img=typeof a[0]==='string'?await new Promise<any>(resolve=>(a[0].startsWith('g_')?p.commonObjs:p.objs).get(a[0],resolve)):a[0];
       if(!img||img.width*img.height<4096||t.images.length>=200)continue;
       let data=img.data;
       if(img.bitmap){
        const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
        const c=canvas.getContext('2d')!;c.drawImage(img.bitmap,0,0);data=c.getImageData(0,0,img.width,img.height).data;
       }
       if(data)await hash(data,loc+" · 图像 "+(j+1));else skipped++;
      }
     }
    }catch{skipped++}
    p.cleanup();
   }
   try{
    const files=await doc.getAttachments();
    for(const a of Object.values(files||{}) as any[])if(/\.(?:mp4|avi|mov|webm|mkv|gif|png|jpe?g|tiff?|webp)$/i.test(a.filename)&&a.content?.length)await hash(a.content,"PDF 附件 "+a.filename,true);
   }catch{t.notes.push("部分 PDF 附件未能读取。")}
   if(empty)t.notes.push(empty+" 页文字层过少，规则无法核验其中的扫描文字。");
   t.notes.push("提取 "+t.curves.length+" 条候选矢量折线、"+t.images.length+" 幅位图。仅比较可读取的对象，未对栅格曲线取点。"+(skipped?"部分图形解析失败。":""));
  }finally{await doc.destroy()}
 }else if(ext==="docx"){
  let total=0;
  const files=unzipSync(bytes,{filter:f=>{
   if(!/^word\/(document\.xml|media\/.+|(?:footnotes|endnotes)\.xml)$/.test(f.name))return false;
   if((total+=f.originalSize)>48000000)throw Error("Word 解压后文件过大");
   return true;
  }});
  if(!files["word/document.xml"])throw Error("Word 文件损坏或已加密");
  for(const [path,data] of Object.entries(files)){
   if(path.includes("/media/")){if(data.length>1024)await hash(data,path,true);continue}
   const xml=new DOMParser().parseFromString(strFromU8(data),"application/xml");
   const visit=(n:Element,cell=false)=>{
    if(n.localName==="t")return n.textContent||"";
    const s:string=Array.from(n.children,(child):string=>visit(child,cell||n.localName==='tc')).join("");
    return s+(n.localName==="tr"||(!cell&&n.localName==="p")?"\n":["tc","tab"].includes(n.localName)?" ":"");
   };
   t.text+=visit(xml.documentElement);
  }
  t.notes.push("Word 仅提取正文、表格、脚注、尾注与内嵌媒体，未保留页码。");
 }else if(["txt","csv","md"].includes(ext||"")){
  t.text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  if(ext==="csv"){
   const rows=t.text.trim().split(/\r?\n/).map(s=>s.split(/[,;\t]/));
   for(let j=0;j<Math.min(100,rows[0].length);j++){
    const v=rows.slice(isNaN(+rows[0][j])?1:0).map(row=>row[j]?.trim()?Number(row[j]):NaN);
    if(v.length>=12&&v.every(Number.isFinite))t.curves.push({loc:"CSV 第 "+(j+1)+" 列",v});
   }
  }
 }else throw Error("不支持此文件格式");
 if(t.text.length>350000)throw Error("单份文档提取后超过 35 万字符，请拆分");
 return t;
}
