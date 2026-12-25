import {useEffect,useRef,useState} from "react";
import {ChevronLeft,ChevronRight,FileSearch,LoaderCircle,X} from "lucide-react";

export function Original({id,where}:{id:string,where:string}){
 const dialog=useRef<HTMLDialogElement>(null),canvas=useRef<HTMLCanvasElement>(null);
 const [page,setPage]=useState(0),[doc,setDoc]=useState<import("pdfjs-dist").PDFDocumentProxy>();
 const [error,setError]=useState(""),[loading,setLoading]=useState(false);
 const pages=Array.from(new Set(Array.from(where.split("对照")[0].matchAll(/第\s*(\d+)\s*页/g),m=>+m[1]))).filter(n=>n>0&&n<=160);
 const open=page>0;
 useEffect(()=>{
  if(!open)return;
  const controller=new AbortController();
  let task:import("pdfjs-dist").PDFDocumentLoadingTask|undefined;
  setError("");setLoading(true);
  void (async()=>{
   try{
    const src=await fetch("/api/papers?id="+encodeURIComponent(id)+"&source=1"+(location.hash.startsWith("#admin/")?"&admin=1":""),{cache:"no-store",signal:controller.signal});
    if(!src.ok)throw Error();
    const data=await src.arrayBuffer(),pdf=await import("pdfjs-dist");
    pdf.GlobalWorkerOptions.workerSrc=(await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    if(controller.signal.aborted)return;
    task=pdf.getDocument({data,isEvalSupported:false,maxImageSize:12000000});
    const result=await task.promise;
    if(!controller.signal.aborted){setDoc(result);setPage(n=>Math.min(n,result.numPages))}
   }catch{if(!controller.signal.aborted)setError("无法显示原稿页。可从论文列表下载文件核对。")}
  })();
  return ()=>{controller.abort();void task?.destroy()};
 },[id,open]);
 useEffect(()=>{
  if(!doc||!page)return;
  let active=true,render:ReturnType<import("pdfjs-dist").PDFPageProxy["render"]>|undefined;
  void (async()=>{
   try{
    setLoading(true);setError("");
    const origin=await doc.getPage(page);
    if(!canvas.current||!active)return;
    const v=origin.getViewport({scale:1});
    const vp=origin.getViewport({scale:Math.min(1800/v.width,2600/v.height)});
    const el=canvas.current;el.width=Math.ceil(vp.width);el.height=Math.ceil(vp.height);
    render=origin.render({canvas:el,viewport:vp});
    await render.promise;
    if(active){setLoading(false);el.parentElement?.scrollTo(0,0)}
   }catch{if(active)setError("此页无法显示。请下载原稿核对。")}
  })();
  return ()=>{active=false;render?.cancel()};
 },[page,doc]);
 if(!pages.length)return null;
 return <div className="origin screen">
 {pages.map(n=><button className="link" key={n} onClick={()=>{setLoading(true);setPage(n);dialog.current?.showModal()}}><FileSearch/>核对原稿第 {n} 页</button>)}
 <dialog className="sheet" ref={dialog} onClose={()=>{setPage(0);setDoc(undefined);setError("")}}>
 <div className="sheetBar">
 <button className="icon" aria-label="上一页" disabled={!doc||page<=1} onClick={()=>setPage(page-1)}><ChevronLeft/></button>
 原稿　第 {page} / {doc?.numPages||"…"} 页
 <button className="icon" aria-label="下一页" disabled={!doc||page>=doc.numPages} onClick={()=>setPage(page+1)}><ChevronRight/></button>
 {loading&&!error&&<LoaderCircle className="spin"/>}
 <button className="icon" aria-label="关闭原稿" onClick={()=>dialog.current?.close()}><X/></button>
 </div><div className="sheetBody">{error&&<p className="alert">{error}</p>}<canvas ref={canvas} hidden={!!error||loading}/></div>
 </dialog></div>
}
