export const INPUT_BYTES = 1_050_000;
export const OUTPUT_BYTES = 1_050_000;
export const INPUT_PIXELS = 3_000_000;
export const INPUT_SIDE = 4096;
export const OUTPUT_SIDE = 1280;
export const DEADLINE_MS = 5000;
export const codecs = Object.freeze({jpeg: 1, png: 2, webp: 3});
export function matchesImageType(bytes, kind) {
  if (kind === 'jpeg') return bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (kind === 'png') return bytes.length >= 8 && bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
  return kind === 'webp' && bytes.length >= 12 && bytes.toString('ascii',0,4) === 'RIFF' &&
    bytes.toString('ascii',8,12) === 'WEBP' && bytes.readUInt32LE(4) === bytes.length - 8;
}
