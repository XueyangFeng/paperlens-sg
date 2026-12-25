import fontUrl from '@fontsource/noto-sans-sc/files/noto-sans-sc-chinese-simplified-400-normal.woff';
import {renderPDF,type PDFReport} from "./pdf-render";
export async function downloadPDF(input:PDFReport){
 const {report}=input;
 const fontRes=await fetch(fontUrl);
 if(!fontRes.ok)throw Error('字体加载失败，请刷新页面后重试。');
 const url=URL.createObjectURL(new Blob([new Uint8Array(await renderPDF(input,await fontRes.arrayBuffer()))],{type:'application/pdf'}));
 const a=document.createElement('a');
 a.href=url;a.download=report.title.replace(/[\\/:*?"<>|]/g,'_').slice(0,64)+'-检测报告.pdf';
 document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
