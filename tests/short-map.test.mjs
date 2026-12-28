import test from 'node:test';
import assert from 'node:assert/strict';
import {mountBottomAd} from '../public/js/ad-bottom.js';

test('short landscape keeps the map accessible without changing the session choice', () => {
  const mq = new EventTarget();
  const button = Object.assign(new EventTarget(), {setAttribute(){}});
  const panel = {dataset:{},querySelector:()=>({}),classList:{add(){}}};
  const shell = {querySelector:s=>s.endsWith('toggle')?button:panel,
    getBoundingClientRect:()=>({height:panel.hidden?40:178})};
  let saved=null, space;
  const win = {matchMedia:()=>mq,sessionStorage:{getItem:()=>saved,setItem:(_,v)=>saved=v}};
  const doc = {addEventListener(){},body:{style:{setProperty:(_,v)=>space=v}}};
  const rotate = matches=>{mq.matches=matches;mq.dispatchEvent(new Event('change'))};
  const ad=mountBottomAd({shell,win,doc,preview:true,config:{width:320,height:100}});
  assert.equal(space,'178px');
  rotate(true);
  assert.equal(space,'40px');
  button.dispatchEvent(new Event('click'));
  assert.equal(panel.hidden,false);
  button.dispatchEvent(new Event('click'));
  assert.equal(saved,null);
  rotate(false);
  assert.equal(panel.hidden,false);
  ad.setExpanded(false);
  rotate(true);
  rotate(false);
  assert.equal(panel.hidden,true);
  assert.equal(saved,'false');
  ad.destroy();
  rotate(true);
  assert.equal(space,'0px');
});
