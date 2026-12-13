import { X509Certificate } from 'node:crypto';
import { fstatSync, readSync, closeSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { emitKeypressEvents } from 'node:readline';
import { Client } from 'pg';
import { activateOwner } from './owner-auth.mjs';

const privateHost = 'postgres.railway.internal';
const isId = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const hexPin = /^[0-9a-f]{64}$/;
class EnrollmentError extends Error {}
const abort = (message) => { throw new EnrollmentError(message); };

export function validateTarget(env, ca) {
  if (env.BALGH_PRODUCTION_MODE !== 'locked' || env.BALGH_PRODUCTION_INTAKE !== 'closed')
    abort('Enrollment requires locked production with public intake closed.');
  const keys = ['PROJECT', 'ENVIRONMENT', 'SERVICE'];
  if (!keys.every(name => isId(env['BALGH_EXPECTED_' + name + '_ID']) &&
    env['BALGH_EXPECTED_' + name + '_ID'] === env['RAILWAY_' + name + '_ID']))
    abort('The verified Railway production service identifiers do not match.');
  const expectedPin = env.BALGH_OWNER_EXPECTED_CA_SHA256;
  if (!hexPin.test(expectedPin || '') || typeof ca !== 'string' || ca.length > 10_000 ||
    !/^\s*-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----\s*$/.test(ca) ||
    ca.split('-----BEGIN CERTIFICATE-----').length !== 2)
    abort('A single production CA and its independently verified SHA-256 pin are required.');
  let x509;
  try { x509 = new X509Certificate(ca); } catch { abort('The pinned production CA is invalid.'); }
  const pin = x509.fingerprint256.replaceAll(':', '').toLowerCase();
  if (pin !== expectedPin || !x509.ca) abort('The production CA pin or certificate authority flag does not match.');
  const now=Date.now();
  if (now < Date.parse(x509.validFrom) || now >= Date.parse(x509.validTo))
    abort('The pinned production CA is not currently valid.');
  return {
    host:privateHost, port:5432, database:'balgh_admin_production', user:'balgh_production_schema_owner',
    ssl:{ca:x509.toString(), servername:privateHost, rejectUnauthorized:true},
    application_name:'balgh-offline-owner-enrollment', connectionTimeoutMillis:5000,
    statement_timeout:5000, query_timeout:6000,
  };
}

function readOperatorPipe(fdValue) {
  if (!/^(?:[3-9]|[1-9][0-9]{1,3})$/.test(fdValue || '')) abort('An inherited private operator pipe is required.');
  const fd=Number(fdValue);
  const bytes=Buffer.alloc(4097);
  try {
    if (!fstatSync(fd).isFIFO()) abort('Operator material must come from a pipe, not a local file or console.');
    let n=0,count;
    while (n<bytes.length && (count=readSync(fd,bytes,n,bytes.length-n,null))>0) n+=count;
    if (n<2 || n>=bytes.length) abort('Invalid private operator material.');
    let obj;
    try { obj=JSON.parse(bytes.subarray(0,n).toString('utf8')); }
    catch { abort('Invalid private operator material.'); }
    if (Object.getPrototypeOf(obj ?? {})!==Object.prototype ||
      Object.keys(obj).sort().join(',')!=='ownerTotpKey,postgresPassword' ||
      typeof obj.postgresPassword!=='string' || !obj.postgresPassword || Buffer.byteLength(obj.postgresPassword)>512 ||
      /[\0\r\n]/.test(obj.postgresPassword) || typeof obj.ownerTotpKey!=='string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(obj.ownerTotpKey) ||
      Buffer.from(obj.ownerTotpKey,'base64url').toString('base64url')!==obj.ownerTotpKey ||
      new Set(Buffer.from(obj.ownerTotpKey,'base64url')).size<16)
      abort('Invalid private operator material.');
    return obj;
  } finally {
    bytes.fill(0);
    try { closeSync(fd); } catch {}
  }
}

export function readHidden(input, output, label, max=256, managedRaw=false) {
  if (!input.isTTY || !output.isTTY || Boolean(input.isRaw)!==managedRaw)
    abort('Use an unrecorded private interactive terminal.');
  emitKeypressEvents(input);
  return new Promise((resolve,reject) => {
    let save=[],done=false;
    const finish=(error) => {
      if(done)return;
      done=true;
      input.removeListener('keypress', key);
      input.removeListener('error', ioError);
      input.removeListener('end', ended);
      process.removeListener('SIGTERM',ended);
      process.removeListener('SIGHUP',ended);
      process.removeListener('SIGINT',ended);
      input.pause();
      if(!managedRaw) try { input.setRawMode(false); } catch {}
      output.write('\n');
      const value=error ? undefined : save.join('');
      save.fill('');
      save=[];
      error ? reject(error) : resolve(value);
    };
    const ended=()=>finish(new EnrollmentError('Enrollment canceled.'));
    const ioError=()=>finish(new EnrollmentError('Private terminal input failed.'));
    const key=(ch,info={})=>{
      if(info.ctrl&&(info.name==='c'||info.name==='d')) return ended();
      if(info.name==='return'||info.name==='enter') return finish();
      if(info.name==='backspace') {save.pop();return;}
      if(info.ctrl||info.meta||typeof ch!=='string'||/[\u0000-\u001f\u007f]/.test(ch)) return;
      for(const value of ch){
        if(save.length>=max) return finish(new EnrollmentError('Enrollment input exceeds its allowed length.'));
        save.push(value);
      }
    };
    input.on('keypress',key);
    input.once('error',ioError);
    input.once('end',ended);
    process.once('SIGTERM',ended);
    process.once('SIGHUP',ended);
    process.once('SIGINT',ended);
    try {
      if(!managedRaw) input.setRawMode(true);
      output.write(label);
      input.resume();
    } catch { ioError(); }
  });
}

export async function collectOwnerInput(prompt) {
  const username=await prompt('Owner username (hidden): ',70);
  const password=await prompt('Owner password (hidden): ',256);
  const confirmed=await prompt('Confirm owner password (hidden): ',256);
  if(password!==confirmed) abort('The passwords did not match.');
  if(!/^[a-z0-9][a-z0-9_.-]{2,69}$/.test(username) || [...password].length<12 || Buffer.byteLength(password)>256)
    abort('Invalid owner username or password length.');
  const secret=(await prompt('Authenticator seed, already added to your authenticator (hidden): ',40)).trim().toUpperCase();
  const code=(await prompt('Current authenticator code (hidden): ',6)).trim();
  if(!/^[A-Z2-7]{32}$/.test(secret) || !/^[0-9]{6}$/.test(code))
    abort('Invalid authenticator seed or current code.');
  return {username,password,secret,code};
}

export async function enrollWithClient(client,input,key) {
  try {
    await client.connect();
    await activateOwner(client,{...input,key});
  } finally { await client.end().catch(()=>{}); }
}

async function main(){
  if(!process.stdin.isTTY||!process.stderr.isTTY||!process.stdout.isTTY||process.stdin.isRaw||
    process.env.NODE_DEBUG || process.env.NODE_OPTIONS || process.env.NODE_DEBUG_NATIVE || process.env.SSLKEYLOGFILE ||
    process.execArgv.length)
    abort('Use an unrecorded private interactive terminal with default Node options and no debugging or TLS key logging.');
  if(!process.env.BALGH_OWNER_CA_FILE) abort('The non-secret pinned production CA file is required.');
  const ca=await readFile(process.env.BALGH_OWNER_CA_FILE,'utf8');
  const target=validateTarget(process.env,ca);
  let input;
  process.stdin.setRawMode(true);
  try{
    input=await collectOwnerInput((label,max)=>readHidden(process.stdin,process.stderr,label,max,true));
  } finally {
    process.stdin.pause();
    process.stdin.setRawMode(false);
  }
  try{
    const operator=readOperatorPipe(process.env.BALGH_OWNER_OPERATOR_SECRETS_FD);
    try{
      const client=new Client({...target,password:operator.postgresPassword});
      await enrollWithClient(client,input,operator.ownerTotpKey);
    } finally {operator.postgresPassword='';operator.ownerTotpKey='';}
  } finally {input.password='';input.secret='';input.code='';}
  process.stdout.write('Production owner activated. Public intake remains closed.\n');
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  try{await main();}
  catch(error){
    process.stderr.write((error instanceof EnrollmentError ? error.message :
      'Enrollment failed. Check private connectivity, database identity, one-time activation state, and current authenticator code.')+'\n');
    process.exitCode=1;
  }
}
