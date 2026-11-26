import {randomBytes,scryptSync} from 'node:crypto';
import {createInterface} from 'node:readline';

const options={N:16384,r:8,p:1,maxmem:64*1024*1024};

async function readHidden(label:string):Promise<string>{
  process.stdout.write(label);
  if(!process.stdin.isTTY){
    const lines=createInterface({input:process.stdin,terminal:false});
    const value=await new Promise<string>((resolve,reject)=>{
      lines.once('line',line=>{lines.close();resolve(line);});
      lines.once('error',reject);
    });
    return value;
  }
  return new Promise((resolve,reject)=>{
    const input=process.stdin;
    let value='';
    const finish=(result?:string,error?:Error)=>{
      input.off('data',onData);
      input.setRawMode(false);
      input.pause();
      process.stdout.write('\n');
      if(error)reject(error);else resolve(result??value);
    };
    const onData=(chunk:Buffer)=>{
      for(const char of chunk.toString('utf8')){
        if(char==='\u0003'){finish(undefined,new Error('cancelled'));return;}
        if(char==='\r'||char==='\n'){finish();return;}
        if(char==='\u007f'||char==='\b'){value=value.slice(0,-1);continue;}
        if(char>=' '&&char<='~')value+=char;
      }
    };
    input.setRawMode(true);
    input.resume();
    input.on('data',onData);
  });
}

try{
  const first=await readHidden('管理员密码（至少 12 位）：');
  const second=await readHidden('再次输入密码：');
  if(first.length<12||first.length>1024||first!==second)throw new Error(first===second?'password_policy':'password_mismatch');
  const salt=randomBytes(16),key=scryptSync(first,salt,64,options);
  process.stdout.write(`密码哈希：scrypt$${salt.toString('hex')}$${key.toString('hex')}\n`);
}catch(error){
  const code=error instanceof Error?error.message:'failed';
  process.stderr.write(code==='password_mismatch'?'两次密码不一致。\n':code==='password_policy'?'密码长度必须为 12 到 1024 位。\n':'未生成密码哈希。\n');
  process.exitCode=1;
}
