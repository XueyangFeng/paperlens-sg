import {useLayoutEffect,useRef,useState} from "react";

type Position={
 route:string,picked:string,q:string,filter:string,risk:string,scroll:number,list:number,open:string[]
};
function read(route:string):Partial<Position>{
 if(typeof window==="undefined")return {};
 const saved=history.state?.paperView;
 return saved?.route===route?saved:{};
}

// Keep only controls and positions in this navigation entry. Fetch report data with fresh authorization.
export function useReportView(id?:string){
 const root=useRef<HTMLDivElement>(null);
 const route=typeof location==="undefined"?"":location.hash;
 const [initial]=useState(()=>read(route));
 const [picked,pick]=useState(initial.picked||""),[q,setQ]=useState(initial.q||"");
 const [filter,setFilter]=useState(initial.filter==="未发现问题"?"没问题":["补充事项","待核验"].includes(initial.filter||"")?"全部":initial.filter||"全部"),[risk,setRisk]=useState(initial.risk==="未发现问题"?"没问题":initial.risk||"");
 const controls=useRef({picked,q,filter,risk});
 useLayoutEffect(()=>{
  controls.current={picked,q,filter,risk};
  if(!root.current||!id||location.hash!==route)return;
  const prev=read(route);
  try{history.replaceState({...history.state,paperView:{...prev,route,...controls.current}},"")}catch{}
 },[picked,q,filter,risk,id,route]);
 useLayoutEffect(()=>{
  const el=root.current;
  if(!id||!el)return;
  const list=el.querySelector<HTMLElement>(".trackList");
  const opened=new Set(initial.open||[]);
  const keys=()=>Array.from(el.querySelectorAll<HTMLDetailsElement>("details")).map(d=>({
   element:d,key:d.dataset.key||d.querySelector("summary")?.textContent?.split(" · ")[0]?.trim()||""
  }));
  for(const {element,key} of keys())if(opened.has(key))element.open=true;
  if(list)list.scrollTop=initial.list||0;
  if(initial.scroll)window.scrollTo(0,initial.scroll);
  let timer:number|undefined;
  const save=()=>{
   if(location.hash!==route)return;
   const view:Position={route,...controls.current,scroll:window.scrollY,list:list?.scrollTop||0,
    open:keys().filter(x=>x.element.open).map(x=>x.key)};
   try{history.replaceState({...history.state,paperView:view},"")}catch{}
  };
  const schedule=()=>{clearTimeout(timer);timer=window.setTimeout(save,120)};
  el.addEventListener("toggle",schedule,true);
  list?.addEventListener("scroll",schedule);
  window.addEventListener("scroll",schedule);
  window.addEventListener("pagehide",save);
  return ()=>{
   clearTimeout(timer);
   el.removeEventListener("toggle",schedule,true);
   list?.removeEventListener("scroll",schedule);
   window.removeEventListener("scroll",schedule);
   window.removeEventListener("pagehide",save);
  };
 },[id,route,initial]);
 return {root,picked,pick,q,setQ,filter,setFilter,risk,setRisk};
}
