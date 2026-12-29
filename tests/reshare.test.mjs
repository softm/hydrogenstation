import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {parseSharedView} from '../public/js/map.js';
import {readSearchArea,writeSearchArea} from '../public/js/discovery-rail-0.4.59.mjs';

test('re-share retains validated public map position until map startup, then follows user moves',()=>{
 const text=readFileSync(new URL('../public/js/app.js',import.meta.url),'utf8');
 const fn=text.slice(text.indexOf('function viewUrl(station){')).split('\n}')[0]+'\n}';
 const params=new URLSearchParams('lat=37.5665&lng=126.978&z=11&mapType=satellite&area=37.3,126.8,37.9,127.2');
 const state={map:null};
 const viewUrl=runInNewContext('('+fn+')',{URL,params,state,readSearchArea,writeSearchArea,sharedView:parseSharedView(params),location:{href:'https://example.org/?private=value'},workspace:null,districts:{},filters:{pressure:'700',vehicle:'car'}});
 const first=new URL(viewUrl()).searchParams;
 assert.equal(first.get('lat'),'37.566500');assert.equal(first.get('lng'),'126.978000');assert.equal(first.get('z'),'11');
 assert.equal(first.get('pressure'),'700');assert.equal(first.get('mapType'),'satellite');
 assert.ok(first.has('area'));assert.ok(!first.has('private'));
 assert.ok(!new URL(viewUrl({id:'test'})).searchParams.has('lat'));
 state.map={getCenter:()=>({lat:37.7,lng:127.1}),getZoom:()=>14};
 const moved=new URL(viewUrl()).searchParams;
 assert.equal(moved.get('lat'),'37.700000');assert.equal(moved.get('z'),'14');assert.ok(!moved.has('area'));assert.ok(!moved.has('mapType'));
});
