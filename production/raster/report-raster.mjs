import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { codecs, INPUT_BYTES, OUTPUT_BYTES, DEADLINE_MS, matchesImageType } from './raster-limits.mjs';

const worker = fileURLToPath(new URL('./report-raster-worker.mjs',import.meta.url));
const maxBase64 = 4*Math.ceil(INPUT_BYTES/3);
let busy = false; // No application-side queue or simultaneous decoder in this process.

export async function sanitizeReportPhoto(value) {
  if (busy || typeof value !== 'string' || value.length > maxBase64 + 24) return null;
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!m || m[2].length > maxBase64 || m[2].length % 4) return null;
  const bytes = Buffer.from(m[2],'base64');
  if (bytes.length > INPUT_BYTES || bytes.toString('base64') !== m[2] || !matchesImageType(bytes,m[1])) return null;
  busy = true;
  try {
    return await new Promise(resolve => {
      const child = spawn(process.execPath,['--max-old-space-size=64',worker],{
        shell:false, stdio:['pipe','pipe','ignore'], windowsHide:true,
        env:{UV_THREADPOOL_SIZE:'1',MALLOC_ARENA_MAX:'2',LANG:'C'},
      });
      const chunks = [];
      let size = 0, discarded = false;
      const abort = () => { discarded = true; child.kill('SIGKILL'); };
      const timer = setTimeout(abort,DEADLINE_MS);
      child.on('error',() => { discarded = true; });
      child.stdin.on('error',abort);
      child.stdout.on('error',abort);
      child.stdout.on('data',chunk=>{
        if (discarded) return;
        size += chunk.length;
        if (size > OUTPUT_BYTES) return abort();
        chunks.push(chunk);
      });
      child.once('close',code=>{
        clearTimeout(timer);
        const clean = !discarded && code === 0 && size >= 4 ? Buffer.concat(chunks,size) : null;
        resolve(clean && matchesImageType(clean,'jpeg') ? {mime:'image/jpeg',bytes:clean} : null);
      });
      child.stdin.end(Buffer.concat([Buffer.of(codecs[m[1]]),bytes]));
    });
  } catch {
    return null;
  } finally { busy = false; }
}
