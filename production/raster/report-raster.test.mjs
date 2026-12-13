import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { sanitizeReportPhoto } from './report-raster.mjs';

const picture = (width=24,height=18)=>sharp({create:{width,height,channels:3,background:{r:100,g:27,b:59}}});
const data = (kind,bytes)=>'data:image/'+kind+';base64,'+bytes.toString('base64');

test('decodes PNG, JPEG, and WebP to fresh decodable JPEG pixels',async()=>{
  for (const kind of ['png','jpeg','webp']) {
    const input=await picture()[kind]().toBuffer();
    const clean=await sanitizeReportPhoto(data(kind,input));
    assert.equal(clean.mime,'image/jpeg');
    assert.notDeepEqual(clean.bytes,input);
    const decoded=await sharp(clean.bytes).raw().toBuffer({resolveWithObject:true});
    assert.equal(decoded.info.width,24); assert.equal(decoded.info.height,18);
    assert.ok(Math.abs(decoded.data[0]-100)<=4);
  }
});
test('removes synthetic metadata while preserving EXIF orientation in pixels',async()=>{
  const input=await picture().jpeg().withMetadata({orientation:6}).withExif({IFD0:{Artist:'SYNTHETIC_PHOTO_LABEL'}}).toBuffer();
  const meta=await sharp(input).metadata();
  assert.ok(meta.exif); assert.equal(meta.orientation,6);
  assert.ok(input.includes(Buffer.from('SYNTHETIC_PHOTO_LABEL')));
  const clean=await sanitizeReportPhoto(data('jpeg',input));
  const result=await sharp(clean.bytes).metadata();
  assert.equal(result.width,18); assert.equal(result.height,24);
  for (const name of ['exif','icc','iptc','xmp','orientation']) assert.equal(result[name],undefined);
  assert.ok(!clean.bytes.includes(Buffer.from('SYNTHETIC_PHOTO_LABEL')));
});
test('resizes ordinary input and limits correctly labeled uploaded data',async()=>{
  const input=await picture(1400,600).png().toBuffer();
  const clean=await sanitizeReportPhoto(data('png',input));
  const result=await sharp(clean.bytes).metadata();
  assert.equal(result.width,1280); assert.ok(result.height<=1280);
  assert.equal(await sanitizeReportPhoto(data('jpeg',input)),null);
  assert.equal(await sanitizeReportPhoto(data('png',Buffer.alloc(1_050_001))),null);
  assert.equal(await sanitizeReportPhoto(data('png',await picture(1800,1800).png().toBuffer())),null);
});
test('does not queue concurrent decoders',async()=>{
  const input=data('jpeg',await picture().jpeg().toBuffer());
  const first=sanitizeReportPhoto(input);
  assert.equal(await sanitizeReportPhoto(input),null);
  assert.ok((await first).bytes.length>0);
});
