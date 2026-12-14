import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

export function localProfile(root,port) {
  if(process.platform!=='win32' || !process.env.LOCALAPPDATA)return;
  const scope=createHash('sha256').update(root.toLowerCase()+'|'+port).digest('hex');
  const path=join(process.env.LOCALAPPDATA,'Qiyan','connections',scope+'.xml');
  if(!existsSync(path))return;
  const script="$ErrorActionPreference='Stop'; $c=Import-Clixml -LiteralPath $env:QIYAN_LOCAL_PROFILE; [Console]::Write($c.GetNetworkCredential().Password)";
  try {
    const apiKey=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{env:{...process.env,QIYAN_LOCAL_PROFILE:path},windowsHide:true,stdio:['ignore','pipe','ignore'],encoding:'utf8',timeout:8000}).trim();
    if(apiKey)return {provider:'deepseek',model:'deepseek-flash',apiKey};
  } catch {console.warn('未能解锁本机 Windows 用户的启研连接。');}
}
