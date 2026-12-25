import {build} from "esbuild";
import {copyFileSync, mkdirSync,writeFileSync} from "node:fs";
import {resolve} from 'node:path';
const folder=process.argv[2]||"outputs/sg",pub=folder+"/www";
mkdirSync(pub,{recursive:true});
const buildBase={bundle:true,logLevel:"info",target:"es2022"};
await build({...buildBase,entryPoints:["standalone/server.mjs"],platform:"node",loader:{".woff":"binary"},format:"cjs",outfile:folder+"/server.cjs",plugins:[{
 name:"local-server",setup(b){
  b.onResolve({filter:/^(cloudflare:workers|.*chatgpt-auth)$/},()=>({path:resolve("standalone/storage.mjs")}));
 }}]});
await build({...buildBase,entryPoints:["standalone/site.tsx"],outdir:pub,loader:{".woff":"file"},format:"esm",splitting:true,minify:true,jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},plugins:[{
 name:"worker-url",setup(b){
  b.onResolve({filter:/pdf\.worker\.min\.mjs\?url$/},()=>({path:"pdf-engine",namespace:"url"}));
  b.onLoad({filter:/.*/,namespace:"url"},()=>({contents:'export default "/worker.mjs"'}));
 }}]});
copyFileSync("node_modules/pdfjs-dist/build/pdf.worker.min.mjs",pub+"/worker.mjs");
copyFileSync("node_modules/@fontsource/noto-sans-sc/LICENSE",pub+"/noto-license.txt");
for(const p of ["document.svg","favicon.svg"])copyFileSync("public/"+p,pub+"/"+p);
writeFileSync(pub+"/index.html",'<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>论文镜 · 学术诚信检测</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/site.css"></head><body><div id="root">正在加载论文镜…</div><script type="module" src="/site.js"></script></body></html>');
