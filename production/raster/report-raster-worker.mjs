import sharp from 'sharp';
import { codecs, INPUT_BYTES, INPUT_PIXELS, INPUT_SIDE, OUTPUT_BYTES, OUTPUT_SIDE, matchesImageType } from './raster-limits.mjs';

// This executable runs in its own child process. Do not import it into the web process.
sharp.cache(false);
sharp.concurrency(1);
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({ operation: ['VipsForeignLoadJpegBuffer','VipsForeignLoadPngBuffer','VipsForeignLoadWebpBuffer'] });

try {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > INPUT_BYTES + 1) throw Error();
    chunks.push(chunk);
  }
  const input = Buffer.concat(chunks,size);
  const kind = Object.keys(codecs).find(k => codecs[k] === input[0]);
  const bytes = input.subarray(1);
  if (!matchesImageType(bytes,kind)) throw Error();
  const image = sharp(bytes, {
    autoOrient:true, failOn:'warning', limitInputPixels:INPUT_PIXELS,
    limitInputChannels:4, unlimited:false, sequentialRead:true,
    ignoreIcc:true, pages:1,
  }).timeout({seconds:3});
  const m = await image.metadata();
  if (m.format !== kind || (m.pages ?? 1) !== 1 || !Number.isInteger(m.width) || !Number.isInteger(m.height) ||
      m.width < 1 || m.height < 1 || m.width > INPUT_SIDE || m.height > INPUT_SIDE || m.width*m.height > INPUT_PIXELS) throw Error();
  const output = await image
    .resize({width:OUTPUT_SIDE,height:OUTPUT_SIDE,fit:'inside',withoutEnlargement:true})
    .flatten({background:'#ffffff'}).toColourspace('srgb')
    .jpeg({quality:79,progressive:false}).toBuffer(); // no metadata copied
  if (output.length < 4 || output.length > OUTPUT_BYTES || !matchesImageType(output,'jpeg')) throw Error();
  process.stdout.write(output);
} catch {
  // Never emit paths, input bytes, metadata, or raw decoder diagnostics.
  process.exitCode = 1;
}
