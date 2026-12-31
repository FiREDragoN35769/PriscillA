import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readStageGlb } from '../src/lib/stageImport.ts';

function glb() {
 const json=Buffer.from('{"asset":{"version":"2.0"}} ');
 const padded=(json.length+3)&~3;
 const bytes=Buffer.alloc(20+padded,32);
 bytes.write('glTF'); bytes.writeUInt32LE(2,4); bytes.writeUInt32LE(bytes.length,8);
 bytes.writeUInt32LE(padded,12); bytes.write('JSON',16); json.copy(bytes,20);
 return bytes;
}
test('accepts GLB bytes regardless of provider MIME type',async()=>{
 for(const type of ['model/gltf-binary','application/octet-stream','text/plain','']) {
  assert.deepEqual(Buffer.from(await readStageGlb(new Blob([glb()],{type}))),glb());
 }
});
test('rejects non-GLBs without relying on a filename extension',async()=>{
 await assert.rejects(readStageGlb(new Blob(['not a GLB'])),/Choose a complete GLB/);
 await assert.rejects(readStageGlb(new Blob([Buffer.alloc(32)])),/not a complete GLB/);
});
test('rejects truncated data, wrong versions and wrong first chunks',async()=>{
 await assert.rejects(readStageGlb(new Blob([glb().subarray(0,24)])),/not a complete GLB/);
 for(const [offset,value] of [[4,1],[16,0]]) {
  const bytes=glb();bytes.writeUInt32LE(value,offset);
  await assert.rejects(readStageGlb(new Blob([bytes])),/not a complete GLB/);
 }
});
test('accepts a complete GLB with extra bytes after its declared length',async()=>{
 const bytes=glb();
 const padded=Buffer.concat([bytes,Buffer.from([1,2,3])]);
 assert.deepEqual(Buffer.from(await readStageGlb(new Blob([padded]))),bytes);
});
test('the stage does not restrict Android document-provider MIME labels',async()=>{
 const source=await readFile(new URL('../src/components/eden/EdenStage.tsx',import.meta.url),'utf8');
 const picker=source.match(/<input\b[^>]*type="file"[^>]*>/)?.[0];
 assert.ok(picker);assert.doesNotMatch(picker,/\baccept\s*=/);
});
