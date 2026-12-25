import {spawnSync} from 'node:child_process';
import {readFileSync, readdirSync, existsSync, mkdtempSync, mkdirSync, rmSync, statSync} from 'node:fs';
import {homedir, tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createInterface} from 'node:readline/promises';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const [action,confirm]=process.argv.slice(2);
const ip='47.237.162.135', key=resolve(process.env.PAPERLENS_SSH_KEY||join(homedir(),'.ssh','paperlens_sg'));
const node=process.execPath;
function run(bin,args,options={}){
 const result=spawnSync(bin,args,{stdio:'inherit',...options});
 if(result.error) throw result.error;
 if(result.status!==0) throw Error(bin+' 执行未成功，请检查上方输出。');
}
function ssh(input){
 const known=resolve('deploy/sg.hosts');
 if(!existsSync(key))throw Error('请先运行 npm run sg:key，再将 .pub 公钥交给老师授权。');
 const jump=process.env.PAPERLENS_JUMP;
 if(jump&&!/^[a-zA-Z0-9][a-zA-Z0-9@._:-]*$/.test(jump))throw Error('跳板机别名无效');
 const args=['-T','-i',key,'-o','IdentitiesOnly=yes','-o','ForwardAgent=no','-o','ClearAllForwardings=yes',
  '-o','StrictHostKeyChecking=yes','-o','UserKnownHostsFile="'+known+'"','-o','GlobalKnownHostsFile=/dev/null',
  '-o','UpdateHostKeys=no','-o','ConnectTimeout=15','-o','ServerAliveInterval=15','-o','ServerAliveCountMax=8',
  '-o','PreferredAuthentications=publickey',...(jump?['-J',jump]:[]),'pl-release@'+ip];
 run('ssh',args,{stdio:['pipe','inherit','inherit'],input:JSON.stringify(input)});
}
async function approve(){
 if(confirm==='--yes')return;
 if(!process.stdin.isTTY)throw Error('发布与回滚需要交互确认，自动化请显式传 --yes。');
 const rl=createInterface({input:process.stdin,output:process.stdout});
 try{
  const answer=await rl.question((action==='publish'?'发布到':'回滚')+'新加坡正式站 '+ip+' 并重启论文镜，输入 '+action+' 确认：');
  if(answer!==action)throw Error('已取消，未执行变更。');
 }finally{rl.close()}
}
function makeKey(){
 if(!existsSync(key)){
  if(existsSync(key+'.pub'))throw Error('仅找到公钥，请先检查私钥路径。');
  mkdirSync(resolve(key,'..'),{recursive:true,mode:0o700});
  run('ssh-keygen',['-t','ed25519','-a','64','-C','paperlens-sg','-f',key]);
 }
 run('ssh-keygen',['-lf',key+'.pub']);
 console.log('只交出这个公钥文件：',key+'.pub');
 console.log(readFileSync(key+'.pub','utf8').trim());
}
function payload(dir){
 const names=['server.cjs',...readdirSync(join(dir,'www')).sort().map(f=>'www/'+f)];
 const files={};
 for(const name of names){
  const path=join(dir,name);
  if(!statSync(path).isFile())throw Error('构建产物异常');
  files[name]=readFileSync(path).toString('base64');
 }
 console.log('待发布文件',names.length,'个，后端 SHA256',createHash('sha256').update(Buffer.from(files['server.cjs'],'base64')).digest('hex'));
 return {action:'publish',files};
}
async function main(){
 if(action==='key')return makeKey();
 if(action==='status')return ssh({action});
 if(action==='rollback'){await approve();return ssh({action})}
 if(!['test','preview','publish','bundle'].includes(action))throw Error('参数应为 key / preview / test / status / publish / rollback / bundle');
 const tmp=mkdtempSync(join(tmpdir(),'paperlens-build-'));
 try{
  const out=join(tmp,'app');
  run(node,['standalone/build.mjs',out]);
  if(action==='preview'){
   console.log('本地临时预览 http://127.0.0.1:18763 ，可注册测试账号，退出后清理数据。');
   return run(node,['server.cjs'],{cwd:out,env:{PATH:process.env.PATH,PAPERLENS_LOCAL:'1',PAPERLENS_DATA:join(tmp,'data')}});
  }
  const env={...process.env,TEST_BUNDLE:join(out,'server.cjs')};
  delete env.PL_LAB_BROWSER;
  for(const suite of ['verify','billing','citations','citation-job','lab','multiuser'])run(node,['tests/'+suite+'.mjs'],{env});
  if(action==='test')return;
  const packet=payload(out);
  if(action==='bundle'){
   const {writeFileSync}=await import('node:fs');
   mkdirSync('outputs',{recursive:true});
   writeFileSync('outputs/sg-release.json',JSON.stringify(packet));
   console.log('已生成离线发布包 outputs/sg-release.json，未连接服务器。');
   return;
  }
  await approve();
  ssh(packet);
 }finally{rmSync(tmp,{force:true,recursive:true})}
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
