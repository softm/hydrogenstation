import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {publishedSnapshot} from '../scripts/preserve-published-data.mjs';

const file = name => readFile(new URL('../public/data/'+name,import.meta.url));
const manifest = await file('manifest.json');
const {file:meta,generatedAt} = JSON.parse(manifest);
const gzip = await file(meta.gzipPath);
const bytes = gunzipSync(gzip);
const source = new Map([['manifest.json',manifest],[meta.path,bytes],[meta.gzipPath,gzip],
  ['collection-status.json',Buffer.from(JSON.stringify({lastSuccessAt:generatedAt}))]]);

test('web-only snapshot matches the original four files byte for byte', async()=>{
  assert.deepEqual(await publishedSnapshot(async name=>source.get(name)),source);
});

test('never mix stale status, missing data, corrupt content or a changed manifest',async()=>{
  for (const [bad,value] of [['collection-status.json',Buffer.from('{}')],[meta.path,null],
        [meta.gzipPath,Buffer.alloc(gzip.length)],[meta.path,Buffer.alloc(bytes.length)]]) {
    await assert.rejects(publishedSnapshot(async name=>name===bad?value:source.get(name)));
  }
  let reads=0;
  await assert.rejects(publishedSnapshot(async name=>{
    if(name==='manifest.json'&&reads++>0)return Buffer.from('{}');
    return source.get(name);
  }),/Snapshot changed/);
});

test('reject paths outside the snapshot before making another request',async()=>{
  const m=JSON.parse(manifest);
  m.file.path='../config.js';
  let calls=0;
  await assert.rejects(publishedSnapshot(async()=>{calls++;return Buffer.from(JSON.stringify(m));}));
  assert.equal(calls,1);
});
