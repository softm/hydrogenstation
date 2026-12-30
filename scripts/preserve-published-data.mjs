// [web-only] builds copy the active Pages snapshot into the disposable build output.
// Never publish the checkout fallback or update the collection cache in this mode.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, readFile, readdir, rename, rm, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';

const base = 'https://softm.github.io/hydrogenstation/data/';
const hash = data => createHash('sha256').update(data).digest('hex');

export async function publishedSnapshot(get) {
  const manifest = await get('manifest.json');
  const {file, totalStations, regions, generatedAt} = JSON.parse(manifest);
  assert.match(file.path, /^stations-[0-9a-f]{16}\.json$/);
  assert.equal(file.gzipPath, file.path+'.gz');
  assert.equal(file.path, 'stations-'+file.sha256.slice(0,16)+'.json');
  const [status, zipped, data] = await Promise.all([
    get('collection-status.json'), get(file.gzipPath), get(file.path)
  ]);
  assert.equal(JSON.parse(status).lastSuccessAt, generatedAt, 'Different collection revisions');
  assert.equal(zipped.length, file.gzipBytes);
  assert.equal(data.length, file.bytes);
  assert.equal(hash(data), file.sha256);
  assert.deepEqual(gunzipSync(zipped), data);
  const {stations} = JSON.parse(data);
  assert.ok(stations.length>0 && stations.length===totalStations && stations.length===file.count);
  assert.equal(new Set(stations.map(row=>row.id)).size, totalStations);
  assert.equal(regions.reduce((n,r)=>n+r.count,0),totalStations);
  for (const r of regions) assert.equal(stations.filter(s=>s.region===r.name).length,r.count);
  assert.deepEqual(await get('manifest.json'), manifest, 'Snapshot changed during download');
  return new Map([['manifest.json',manifest],['collection-status.json',status],
                  [file.gzipPath,zipped],[file.path,data]]);
}

async function download(name) {
  const url = new URL(name,base);
  url.searchParams.set('revisionCheck',Date.now().toString());
  const response = await fetch(url,{cache:'no-store', redirect:'error', signal:AbortSignal.timeout(30000)});
  if (!response.ok) throw Error(name+' HTTP '+response.status);
  return Buffer.from(await response.arrayBuffer());
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const snapshot = await publishedSnapshot(download);
  const dist = fileURLToPath(new URL('../dist/',import.meta.url));
  const staging = join(dist,'.verified-data');
  const output = join(dist,'data');
  await mkdir(staging);
  for (const [name,bytes] of snapshot) {
    await writeFile(join(staging,name),bytes);
    assert.deepEqual(await readFile(join(staging,name)),bytes);
    console.log('Preserved',name,hash(bytes));
  }
  // Replace only generated files, after verifying all four published responses.
  assert.ok((await readdir(output)).every(name=>snapshot.has(name) || /^stations-[0-9a-f]{16}\.json(?:\.gz)?$/.test(name)));
  await rm(output,{recursive:true});
  await rename(staging,output);
}
