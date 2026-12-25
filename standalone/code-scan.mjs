import {inflateRawSync,crc32} from 'node:zlib';
import {createHash} from 'node:crypto';
export const hash=b=>createHash("sha256").update(b).digest("hex");
const MB=1048576;
const source=/\.(?:py|pyi|ipynb|r|rmd|m|jl|sh|bash|c|h|cc|cpp|cu|hpp|java|rs|go|scala|sql|js|ts|lua|pl|do|sas|sps|stan|kt|f90|swift)$/i;
const docs=/(\.(?:json|ya?ml|toml|ini|cfg|md|txt|lock|csv|tsv|log|xml|tex)|(^|\/)(makefile|dockerfile|readme|license))$/i;
const decode=b=>new TextDecoder('utf8',{fatal:true}).decode(b);
function check(ok,msg="无法读取代码包，请上传普通、未加密的 UTF-8 ZIP。"){if(!ok)throw Error(msg)}
// Read only stored and DEFLATE entries in memory. Bound the inflater itself, not just ZIP claims.
export function unpack(buf,only=-1){
 check(buf.length<=10*MB&&buf.length>=22,"代码 ZIP 不能为空或超过 10 MB。");
 const int=i=>buf.readUInt32LE(i),short=i=>buf.readUInt16LE(i);
 let end=buf.length-22;
 while(end>=Math.max(0,buf.length-65557)&&int(end)!==0x06054b50)end--;
 check(end>=0&&end+22+short(end+20)===buf.length&&!int(end+4));
 const n=short(end+10),central=int(end+16),names=new Set(),out=[];
 check(n<=1000&&short(end+8)===n&&central+int(end+12)===end,"代码包目录过多或不支持此 ZIP 格式。");
 let p=central,total=0;
 for(let i=0;i<n;i++){
  check(p+46<=end&&int(p)===0x02014b50);
  const size=int(p+24),cs=int(p+20),method=short(p+10),a=int(p+42),len=short(p+28),expected=int(p+16);
  check(len>0&&len<=600&&!(short(p+8)&1)&&[0,8].includes(method)&&a+30<=central&&int(a)===0x04034b50&&short(a+8)===method&&!(short(a+6)&1));
  const name=decode(buf.subarray(p+46,p+46+len)).normalize("NFC");
  check(short(a+26)===len&&buf.subarray(a+30,a+30+len).equals(buf.subarray(p+46,p+46+len)));
  check(name.length<=240&&!/[\\:\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(name)&&!name.replace(/\/$/,'').split('/').some(x=>!x||x==='.'||x==='..'||/[. ]$/.test(x))&&!names.has(name.toLowerCase())&&(short(p+40)&0xf000)!==0xa000,"请移除重复路径、特殊路径和符号链接。");
  names.add(name.toLowerCase());
  const offset=a+30+len+short(a+28);
  p+=46+len+short(p+30)+short(p+32);
  check(offset+cs<=central&&p<=end);
  total+=size;
  check(size<=4*MB&&total<=30*MB,"解压后单文件最多 4 MB，合计最多 30 MB。请移除权重和大型数据。");
  check(!/(^|\/)(\.git|node_modules|\.venv|venv|\.ssh|\.aws|\.env(?:\..*)?|id_rsa|id_ed25519|credentials\.json)(\/|$)|\.(pem|p12|key|pfx)$/i.test(name),"请移除密钥、环境变量、版本库和依赖目录后重新压缩。");
  if(name.endsWith('/')||/(^|\/)(__MACOSX|\.DS_Store|__pycache__)(\/|$)/.test(name))continue;
  check(out.length<500,"代码包最多包含 500 个文件。");
  const entry={name,size};
  out.push(entry);
  if(only!==-1&&only!==out.length-1)continue;
  const raw=buf.subarray(offset,offset+cs),bytes=method===8?inflateRawSync(raw,{maxOutputLength:Math.max(size,1)}):raw;
  check(bytes.length===size&&crc32(bytes)===expected);
  check(!/-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----|sk-(?:proj-)?[A-Za-z0-9_-]{40,}|ghp_[a-zA-Z0-9]{36}/.test(bytes.toString('latin1')),"代码包疑似含有密钥，请移除后重试。");
  entry.sha=hash(bytes);
  entry.code=source.test(name);
  if(entry.code||docs.test(name)){
   try{entry.text=decode(bytes).replace(/\r\n?/g,"\n");check(!entry.text.includes('\0'))}
   catch{if(entry.code)throw Error("请将源代码保存为 UTF-8 纯文本。");delete entry.text}
   if(/\.ipynb$/i.test(name)){
    const notebook=JSON.parse(entry.text);
    check(Array.isArray(notebook.cells),"请使用有效的 Jupyter Notebook。");
    entry.text=notebook.cells.flatMap((c,i)=>c.cell_type==='code'?["# Cell "+(i+1),Array.isArray(c.source)?c.source.join(""):String(c.source||"")]:[]).join("\n");
   }
  }
 }
 check(p===end);
 return out;
}
const specs=[
 ["用随机数生成实验成绩",/(?:acc(?:uracy)?|f1|auc|precision|recall|reward|scores?|results?|metrics?|ndcg|loss)\w*\s*(?::?=|\.append\().{0,90}\b(?:random|randn?|uniform|normal|rnorm|runif)\b/i,"成绩变量直接用到随机数。请确认这段代码只生成模拟数据，核对论文表格能否追溯到真实运行日志。"],
 ["直接写入实验数值",/(?:acc(?:uracy)?|f1|auc|precision|recall|reward|scores?|results?|metrics?|ndcg|loss)\w*\s*(?::?=|<-)\s*(?:np\.array\()?\s*\[\s*[-.\d]+(?:\s*,\s*[-.\d]+){2,}/i,"一组成绩直接写在代码里。画图时很常见，请核对这些数字来自哪份运行记录。"],
 ["训练时使用测试集",/\.(?:fit|fit_transform|partial_fit|train_on_batch)\(\s*(?:x_?test|test\w*)\b/i,"训练或拟合函数接收了名字像测试集的数据。请检查测试样本是否提前参与了训练。"],
 ["依据测试成绩选模型",/(?:if\s+(?:best\w*\s*[<>]=?\s*)?test\w*\s*[<>]|best\w*\s*=\s*(?:np\.)?(?:argmax|max|min)\(\s*test|validation_data\s*=\s*\(?\s*(?:x_test|test\w*))/i,"测试成绩可能参与了调参或模型选择，这会让最后的测试结果偏乐观。"],
 ["训练集与测试集重叠",/\b(?:x_?test|test(?:_data|_set|_loader)?)\s*=\s*(?:x_?train|train(?:_data|_set|_loader)?)\s*(?:$|#|;|\.copy\(\))/i,"测试变量看起来直接取自训练变量。请检查之后是否独立分割，并比对两组样本编号。"],
 ["选择性汇报多次运行",/(?:max|min|topk|argmax)\(\s*(?:seed|trial|run|repeat)\w*(?:\s*[,)]|\[)/i,"代码从多次运行中选择极值。请对照论文是否声明了取最好成绩，或应当汇报平均值。"],
 ["修改模型输出",/(?:acc(?:uracy)?|f1|auc|precision|recall|reward|scores?|results?|metrics?|ndcg)\w*\s*[+-]=\s*0\.\d+/i,"程序给结果加上或减去了固定小数。请确认是合理的校准，并核对处理前后的数值。"],
 ["本机专用路径",/["'](?:\/Users\/|\/home\/|[a-z]:\\Users\\)/i,"依赖个人电脑路径，换一台机器可能找不到文件。请提供相对路径或配置方式。"]
];
export function scan(entries,prior,paperHash){
 const old=new Map((prior?.files||[]).map(f=>[f.name,f.sha]));
 const files=[],excerpts=[],checks=specs.map(([label,,why])=>({label,why,hits:[],count:0}));
 const code=entries.filter(e=>e.code&&e.text?.trim());
 check(code.length,"未识别到有效源代码，请将 Python、R、MATLAB、Notebook 等代码放入 ZIP。");
 let chars=0,lines=0,seed=false,rng=false;
 for(const [i,e] of entries.entries()){
  const {text,...meta}=e;
  const change=!old.has(e.name)?"新增":old.get(e.name)===e.sha?"未变":"修改";
  old.delete(e.name);
  const file={...meta,change,lines:0,sent:0};
  files.push(file);
  if(text==null)continue;
  const count=(text.match(/\n/g)||[]).length+1;
  check(count<=100000,"单个文本文件最多 10 万行。");
  file.lines=count;
  if(!e.code)continue;
  lines+=count;chars+=text.length;
  check(lines<=250000&&chars<=6000000,"源代码合计最多 25 万行、600 万字符。请移除依赖和自动生成的文件。");
  for(const [j,s] of text.split("\n").entries()){
   if(/^\s*(?:#|\/\/|%|$)/.test(s))continue;
   check(s.length<=10000,"代码单行超过 1 万字符，请移除压缩或自动生成的文件。");
   seed ||= /\b(?:manual_seed|set_seed|seed|set\.seed|random_state|default_rng)\s*[=(]\s*\w/i.test(s);
   rng ||= /\b(?:random|shuffle|randn?|dropout|train_test_split|runif|rnorm)\b/i.test(s);
   for(const [k,[,re]] of specs.entries())if(re.test(s)){
    const x=checks[k];x.count++;
    if(x.hits.length<8)x.hits.push({file:i,line:j+1,snippet:s.trim().slice(0,240)});
   }
  }
 }
 const checkFile=(label,ok,why)=>checks.push({label,count:ok?0:1,hits:[],why});
 checkFile("运行说明",entries.some(e=>/(^|\/)readme\b/i.test(e.name)&&e.text?.trim()),"没有找到非空 README。请写清从准备数据到生成图表的运行步骤。");
 checkFile("依赖与环境",entries.some(e=>/(^|\/)(?:requirements.*\.txt|environment\.ya?ml|pyproject\.toml|dockerfile|package\.json|renv\.lock|manifest\.toml|project\.toml|pom\.xml|go\.mod|cargo\.toml|description|makefile)$/i.test(e.name)&&e.size),"未识别到常见环境文件。请确认依赖版本或提供安装方法。");
 checkFile("随机种子",!rng||seed,"看到了随机操作，但没识别到固定种子的常见写法。请确认如何重复同一次实验。");
 if(!rng)checks.at(-1).na=true;
 // Include short files first, then spread remaining context over all other sources.
 let left=90000;
 const selected=files.map((f,i)=>i).filter(i=>files[i].code||/(?:readme|requirements|config|environment)/i.test(files[i].name)&&files[i].lines).sort((a,b)=>entries[a].text.length-entries[b].text.length);
 selected.forEach((i,j)=>{
  const budget=Math.floor(left/(selected.length-j)),f=files[i];
  let body="";
  for(const line of entries[i].text.split("\n")){
   const next=(f.sent+1)+" "+line+"\n";
   if(body.length+next.length>budget)break;
   body+=next;f.sent++;
  }
  if(body)excerpts.push({file:i,path:f.name,lines:body});
  left-=body.length;
 });
 return {files,removed:[...old.keys()],paperHash,paperChange:!prior?"首稿":prior.paperHash===paperHash?"与上一版相同":"文件有变化",checks,lines,excerpts};
}
