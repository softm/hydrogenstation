// The normal route loads neither the adapter nor its CSS.
const entityEntry=document.documentElement.dataset.entity;
const entityUI=entityEntry ? await import(new URL(entityEntry,document.baseURI)) : null;
const entityProfile=entityUI ? await import('./entity-profile.js') : null;
let entityView;
import {attachFilterShell} from './required-filter-0.4.64.js';
import {createResultReturn,bindFilterDraft} from './result-return-0.4.63.mjs';
// Address tools @ softm/hannun-map-web b4b280b127b5259b9cc29ee6f512c4936cfd45f7
import {createPlaceSearch,mountSearchTools} from './address-b4b280b127/discovery-tools.mjs';
// softm/hannun-map-web @ 23b108589599cfcd3e0e440e9ec9af4d8a842375
import {mountDiscoveryRail,districtFilter,readSearchArea,writeSearchArea} from './discovery-rail-0.4.59.mjs';
import {shouldFitResults,mountDiscoveryControls} from './discovery-84b3e380a9.mjs';
import {createRegionFallback} from '../vendor/hannun-map/region-fallback.mjs';
import {showLocationHelp} from '../vendor/hannun-map/location-help.mjs';
import {createResultFit} from '../vendor/hannun-map/explore.mjs';
import {openLinkActions} from '../vendor/hannun-map/link-actions.mjs';
import {connectLists} from './public-lists.mjs';
let publicLists;
import {createComparisonView,toggleCollectionId} from '../vendor/hannun-map/comparison-workspace.mjs';
import {mountWorkspace} from './workspace.js';
let workspace;
import {mountStationComparison} from './station-comparison.js';
import {lookup,mergeStatus} from './live-status.js';
import {mountFilterSummary} from '../vendor/hannun-map/filter-popup.mjs';
import { createMap, escapeHtml as e, parseSharedView } from './map.js';
import { loadDataset } from './data.js';
import { REGION_ORDER,statusOf,queryStations,priceText,hasPrice,distanceKm,formatTime,todayHours,fittedView,ageSeconds } from './domain.js';
import { mountAdBanner } from './ads.js';
import { mountBottomAd } from './ad-bottom.js';

const $=id=>document.getElementById(id);
const config=window.H2_CONFIG||{};
const params=new URLSearchParams(location.search);
const sharedView=parseSharedView(params);
const districts=districtFilter($('districtSelect'),(params.get('district')||'').slice(0,60));
let discoveryRail;
const state={stations:[],manifest:null,collection:null,rows:[],selected:null,map:null,bounds:null,origin:null,busy:false,priceRanks:new Map()};
const filters={keyword:params.get('q')||'',region:params.get('region')||'',vehicle:'car',pressure:'',maxPrice:'',open:false,favorite:false,viewport:false,sort:'name'};
// An initial location permission prompt may resolve after a search has started.
let initialScopeCancelled=Boolean(filters.keyword||filters.region||districts.value||sharedView||params.get('station'));
function keepUserScope(){
  initialScopeCancelled=true;
  document.removeEventListener('click',claimScope,true);
  document.removeEventListener('input',claimScope,true);
}
function claimScope(event){
  if(event.target.closest('button,select,input,.station-card'))keepUserScope();
}
document.addEventListener('click',claimScope,true);
document.addEventListener('input',claimScope,true);
let favorites=new Set();
try { const saved=JSON.parse(localStorage.getItem('h2-favorites-v1')||'[]');if(Array.isArray(saved)) favorites=new Set(saved.filter(x=>typeof x==='string')); } catch {}
let toastTimer,searchTimer,refreshTask,focusBeforeDetail;
function toast(message) {$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4500);}
function saveFavorites(){try{localStorage.setItem('h2-favorites-v1',JSON.stringify([...favorites]));}catch{toast('이 브라우저에서는 관심 충전소를 저장할 수 없습니다.');}}
const adConfig=window.H2_AD_CONFIG||{};
const placement=name=>({enabled:adConfig.enabled,script:adConfig.script,...(adConfig.placements?.[name]||{})});
function createAdHost(modifier){const host=document.createElement('section');host.className=`adfit-banner ${modifier}`;host.hidden=true;host.setAttribute('aria-label','광고');host.innerHTML='<span class="adfit-label">광고</span><div class="adfit-creative"></div>';return host;}
const listAdHost=createAdHost('adfit-banner--list');
const listAdHosts=[listAdHost,createAdHost('adfit-banner--list')];
const listAds=listAdHosts.map((host,index)=>mountAdBanner({host,root:$('list'),config:placement(index?`list${index+1}`:'list'),preview:false}));
const detailAdHost=createAdHost('adfit-banner--detail');
const detailAd=mountAdBanner({host:detailAdHost,root:$('detail-content'),config:placement('detail'),preview:false});
const bottomAdShell=document.createElement('aside');
bottomAdShell.className='ad-bottom';bottomAdShell.hidden=true;bottomAdShell.setAttribute('aria-label','하단 광고');
bottomAdShell.innerHTML='<button type="button" class="ad-bottom-toggle" aria-controls="bottomAdPanel" aria-expanded="true">광고 접기</button><section id="bottomAdPanel" class="adfit-banner ad-bottom-panel" aria-label="광고"><span class="adfit-label">광고</span><div class="adfit-creative"></div></section>';
document.body.append(bottomAdShell);
mountBottomAd({shell:bottomAdShell,config:placement('bottom'),preview:false});

for (const region of REGION_ORDER) {const option=document.createElement('option');option.value=region;option.textContent=region;$('region').append(option);}
$('keyword').value=filters.keyword;
if (REGION_ORDER.includes(filters.region)) $('region').value=filters.region;else filters.region='';

// Only restore public search controls. Never include the private favorites list.
for(const [key,id] of [['vehicle','vehicle'],['pressure','pressure'],['sort','sort']]){
  const value=params.get(key);
  if(value!==null&&[...$(id).options].some(option=>option.value===value))$(id).value=filters[key]=value;
}
if(/^\d{1,6}$/.test(params.get('price')||''))$('max-price').value=filters.maxPrice=params.get('price');
if(params.get('open')==='1')$('open-only').checked=filters.open=true;
function topPriceRanks(rows){
  const ranked=(Array.isArray(rows)?rows:[]).filter(hasPrice).slice().sort((a,b)=>a.pricePerKg-b.pricePerKg||a.name.localeCompare(b.name,'ko-KR')).slice(0,5);
  return new Map(ranked.map((station,index)=>[String(station.id),index+1]));
}
const comparison=mountStationComparison({
  list:$('list'),detail:$('detail'),key:'h2-station-v1',rows:()=>state.stations,select:selectStation,toast,
  fields:[['주소',s=>s.address],['운영 상태',s=>statusOf(s).label],
    ['대기',s=>{const n=statusOf(s).queue;return n==null?'미확인':n+'대'}],
    ['가격',s=>hasPrice(s)?priceText(s)+'원/kg':null],['충전 압력',s=>s.pressureLabel],
    ['차량',s=>s.vehicleLabel],['오늘 운영시간',todayHours]]
});
function card(s){
  const status=statusOf(s), km=state.origin?distanceKm(state.origin,s):null, rank=state.priceRanks.get(String(s.id))||null;
  const queue=status.queue!==null?`대기 ${status.queue}대`:'대기 미확인';
  return `<article class="station-card${state.selected===s.id?' selected':''}${rank?' top-price-card':''}" data-id="${e(s.id)}"><button class="select-station" type="button" data-select="${e(s.id)}" aria-label="${e(s.name)} 상세정보" aria-pressed="${state.selected===s.id}"><div class="card-status">${rank?`<span class="top-price-rank">최저가 ${rank}위</span>`:''}<span class="status-tag ${status.tone}"><i class="dot ${status.tone}"></i>${e(status.label)}</span><span>${e(s.vehicleLabel)}</span><span class="distance">${km!==null?`${km.toFixed(1)} km`:e(s.region)}</span></div><h2>${e(s.name)}</h2><p class="address">${e(s.address||'주소 미제공')}</p><div class="card-bottom"><div class="price${hasPrice(s)?'':' missing'}">${e(priceText(s))}${hasPrice(s)?'<small>원/kg</small>':''}</div><div class="card-facts">${e(queue)} · ${e(s.pressureLabel)}<br>${e(todayHours(s))}</div></div></button>${comparison.button(s,e)}<button class="favorite-btn" type="button" data-favorite="${e(s.id)}" aria-label="${e(s.name)} 즐겨찾기" aria-pressed="${favorites.has(s.id)}"></button></article>`;
}
function summaries(){return new Map(state.stations.map(s=>{const summary=statusOf(s);return [s.id,{tone:summary.tone,label:summary.label,price:s.pricePerKg,topRank:state.priceRanks.get(String(s.id))||null}];}));}

const reading=createResultReturn();
const findRow=id=>$('list').querySelector('.station-card[data-id="'+CSS.escape(String(id))+'"]');
const summaryView=mountFilterSummary(document.querySelector('.search-controls'),{reset:()=>nation({reset:true})});
function render({preserveScroll=true}={}){
  const active=[];
  districts.update(filters.region?state.stations.filter(s=>s.region===filters.region):state.stations,state.stations.length>0);
  discoveryRail?.sync();
  if(districts.value)active.push({label:districts.value,remove:()=>{districts.set('');search()}});
  for(const [key,id,label] of [['keyword','keyword'],['region','region'],['vehicle','vehicle'],['pressure','pressure'],['maxPrice','max-price'],['open','open-only','영업 확인'],['favorite','favorites-only','관심 충전소']]){
    if(!filters[key])continue;
    const control=$(id);
    active.push({label:label||control.selectedOptions?.[0]?.textContent||(key==='maxPrice'?filters[key]+'원/kg 이하':filters[key]),remove:()=>{
      if(label)control.checked=false;else control.value='';
      search();
    }});
  }
  summaryView.update(active);
  workspace?.ui.setExtraConditionsActive(Boolean(active.length>0));
  const top=workspace?.scroller.scrollTop||0;
  const shownIds=cardView.update(comparison.ids,workspace?.ui.root.dataset.workspace==='saved'&&savedKind==='compared');
  const savedIds=savedKind==='compared'?new Set(shownIds):favorites;
  state.rows=workspace?.ui.root.dataset.workspace==='saved'?state.stations.filter(s=>savedIds.has(String(s.id))):queryStations(districts.select(state.stations),filters,{bounds:state.bounds,origin:state.origin||state.map?.getCenter(),favorites});
  state.rows=reading.order(state.rows);
  state.priceRanks=topPriceRanks(state.rows);
  $('result-count').textContent=state.rows.length.toLocaleString('ko-KR');
  if($('focus-list-count'))$('focus-list-count').textContent=state.rows.length.toLocaleString('ko-KR');
  if($('list-sheet-count'))$('list-sheet-count').textContent=state.rows.length.toLocaleString('ko-KR');
  if($('focus-favorite-count'))$('focus-favorite-count').textContent=favorites.size.toLocaleString('ko-KR');
  $('scope-label').textContent=filters.viewport?'현재 지도 안':filters.region||'전국 조회';
  $('scope-label').closest('.list-meta').classList.toggle('region-in-rail',!filters.viewport);
  $('list').setAttribute('aria-busy','false');
  if (state.rows.length) {
    const fragment=document.createDocumentFragment();
    state.rows.forEach((s,index)=>{const template=document.createElement('template');template.innerHTML=card(s);fragment.append(template.content);if([5,11].includes(index))fragment.append(listAdHosts[(index+1)/6-1]);});
    $('list').replaceChildren(fragment);listAds.forEach(ad=>ad.update(state.rows.length));
  } else {
    $('list').innerHTML='<div class="empty"><div class="empty-symbol">H₂</div><h2>조건에 맞는 충전소가 없어요</h2><p>지도를 넓히거나 검색 조건을 바꿔 보세요.\n상태가 오래된 곳은 ‘영업 확인’에서 제외됩니다.</p><button data-action="nation">전국 충전소 보기</button></div>';
  }
  if(workspace)workspace.scroller.scrollTop=preserveScroll?top:0;
  publicLists?.update(state.rows);
  workspace?.sync(state.rows,state.selected);
  entityView?.render(state.rows,$('list').querySelectorAll('.station-card'));
  state.map?.setStations(state.rows,{selectedId:state.selected,summaries:summaries()});
  const delayed=state.manifest&&ageSeconds(state.manifest.generatedAt)>(state.manifest.freshnessThresholdSeconds||900);
  $('collected-at').textContent=state.manifest?`${delayed?'갱신 지연 · ':''}수집 ${formatTime(state.manifest.generatedAt)} KST`:'수집 정보 없음';
}
function viewUrl(station){
  const u=new URL(location.href);u.search='';
  if(station)u.searchParams.set('station',station.id);
  else {
    workspace?.writeView(u.searchParams);
    if((state.map?.getMapType?.() || (!state.map && sharedView && params.get('mapType')))==='satellite')u.searchParams.set('mapType','satellite');
  }
  for(const [key,value] of Object.entries({q:filters.keyword,region:filters.region,pressure:filters.pressure,price:filters.maxPrice,sort:filters.sort,open:filters.open?'1':''})){
    if(value)u.searchParams.set(key,value);
  }
  u.searchParams.set('vehicle',filters.vehicle);
  if(!station&&districts.value)u.searchParams.set('district',districts.value);
  if(!station&&filters.viewport)writeSearchArea(u.searchParams,state.bounds);
  // A recipient can re-share the list before the asynchronous map SDK is ready.
  const pending=!station&&!state.map&&sharedView;
  const center=state.map?.getCenter() || pending?.center;
  const zoom=state.map?.getZoom() ?? pending?.zoom;
  if(pending&&!filters.viewport){
    const area=readSearchArea(params.get('area'));
    if(area)writeSearchArea(u.searchParams,area);
  }
  if(center&&Number.isFinite(zoom)){
    u.searchParams.set('lat',center.lat.toFixed(6));u.searchParams.set('lng',center.lng.toFixed(6));u.searchParams.set('z',zoom);
  }
  return u.href;
}
const directResults=new Map(),requests=new Map();
function applyDirect(station){
  const result=directResults.get(station.id);
  if(!result)return station;
  try{return mergeStatus(station,result);}
  catch{directResults.delete(station.id);return station;}
}
function directNote(s){
  const request=requests.get(s.id);
  if(request?.pending)return '하잉에서 운영 상태와 대기 차량을 확인하고 있습니다.';
  if(request?.failed)return '직접 조회 지연 · 이전 확인 시각을 유지합니다.';
  return s.direct?'하잉 직접 조회 · 최대 60초 캐시':'정기 수집 자료';
}
async function updateSelected(){
  const id=state.selected;
  if(!id||document.hidden||$('detail').hidden)return;
  const prev=requests.get(id);
  if(prev?.pending||Date.now()<prev?.retry)return;
  const request={pending:true,retry:Date.now()+60000};
  requests.set(id,request);
  const note=$('direct-status');
  if(note)note.textContent=directNote({id});
  entityView?.refresh();
  try{
    const data=await lookup(id);
    const index=state.stations.findIndex(row=>row.id===id);
    if(index<0)return;
    const current=state.stations[index];
    const next=mergeStatus(current,data);
    if(next!==current){
      directResults.set(id,data);
      state.stations[index]=next;
      render();
    }
  }catch{request.failed=true;}
  finally{
    request.pending=false;
    if(state.selected===id&&!$('detail').hidden){
      const row=state.stations.find(s=>s.id===id);
      if(row)detail(row);
    }
  }
}
function detail(s){
  const status=statusOf(s);
  const days=['월','화','수','목','금','토','일','공휴일'];
  const hours=Object.entries(s.hours||{}).map(([,h],i)=>`<tr><th>${days[i]}</th><td>${h.enabled===false?'정기 휴무':h.start&&h.end?`${e(h.start)}–${e(h.end)}`:'미제공'}</td></tr>`).join('');
  const phone=(s.phone||'').replace(/[^+\d]/g,'');
  const naverSearch=`https://map.naver.com/p/search/${encodeURIComponent(s.name+' '+s.address)}`;
  const kakaoSearch=`https://map.kakao.com/link/search/${encodeURIComponent(s.name)}`;
  const mapPoint=Number.isFinite(s.lat)&&Number.isFinite(s.lng);
  const naverNav=mapPoint?`https://map.naver.com/p/directions/-/${s.lng},${s.lat},${encodeURIComponent(s.name)},0,PLACE_POI/-/car?c=15.00,0,0,0,dh`:naverSearch;
  const queue=status.queue!==null?`${status.queue}대 (조회 ${formatTime(s.observedAt)} KST)`:'현재 대기차량 수 미확인';
  const waitingBreakdown=status.open&&(Number.isInteger(s.waitingCars)||Number.isInteger(s.waitingBuses))?`<br><small>승용 ${s.waitingCars??'미제공'} · 승용 외 ${s.waitingBuses??'미제공'}대</small>`:'';
  const content=$('detail-content');
  const scroller=content.closest('.hn-content') || $('detail');
  const same=content.dataset.stationId===String(s.id);
  const scrollTop=same?scroller.scrollTop:0;
  const expanded=new Set(same?[...content.querySelectorAll('details[open]')].map(el=>el.dataset.section):[]);
  const focused=same && content.contains(document.activeElement)?document.activeElement:null;
  const focusSection=focused?.closest('details')?.dataset.section;
  const focusAction=focused?.dataset.action;
  content.dataset.stationId=String(s.id);
  content.innerHTML=`
    <div class="detail-head" data-hn-card>
      <button class="detail-close" data-action="close" aria-label="상세정보 닫기">×</button>
      <div class="h2-current"><span data-hn-badge class="status-tag ${status.tone}"><i class="dot ${status.tone}"></i>${e(status.label)}</span><div class="detail-price"><span class="price${hasPrice(s)?'':' missing'}">${e(priceText(s))}${hasPrice(s)?'<small>원 / kg</small>':''}</span></div></div>
      <h2>${e(s.name)}</h2>
      <div class="h2-location"><p class="address">${e(s.address||'주소 미제공')}</p>
        ${s.address?'<button type="button" data-action="copy-address">주소 복사</button>':''}</div>
      <p class="micro">가격 조회 ${formatTime(s.priceObservedAt)} KST · 현장가 상이 가능</p>
    </div>
    <div class="detail-content">
      ${!status.fresh?`<div class="notice"><span data-hn-badge="caution">수집 지연 · 현재 상태 확인 필요</span> 마지막 수집 상태: ${e(status.previousLabel)}</div>`:''}
      <section data-hn-card><h3>이용 정보</h3>
      <dl class="h2-visit">
        <dt>이용 차종</dt><dd>${e(s.vehicleLabel)}${s.vehicles.length===1&&s.vehicles[0]==='bus'?'<br><strong>승용차 충전 불가 · 버스 전용</strong>':''}</dd>
        <dt>대기 현황</dt><dd>${e(queue)}${waitingBreakdown}</dd>
        <dt>오늘 운영</dt><dd>${e(todayHours(s))}<br><small>정기시간표 · 공휴일 별도 확인</small></dd><dt>휴게 시간</dt><dd>${s.breakTime?.start&&s.breakTime?.end?`${e(s.breakTime.start)}–${e(s.breakTime.end)}`:'미제공'}</dd>
      </dl>
      ${s.notice?`<p class="notice">${e(s.notice)}</p>`:''}
      <dl class="h2-source"><dt>상태 출처</dt><dd id="direct-status" role="status">${directNote(s)}</dd></dl>
      <details class="hours" data-section="hours"><summary>요일별 운영시간</summary><table><tbody>${hours}</tbody></table></details>
      </section>
      <section data-hn-card><h3>시설·이용 안내</h3>
      <dl><dt>설비 표기</dt><dd>${e(s.pressureLabel)}<br><small>차량 충전압력과 다를 수 있음</small></dd><dt>시설 유형</dt><dd>${e([s.stationType,s.equipmentType].filter(Boolean).join(' · ')||'미제공')}</dd><dt>결제 방법</dt><dd>${e(s.payment||'미제공')}</dd><dt>충전소 전화</dt><dd>${phone?`<a href="tel:${e(phone)}">${e(s.phone)}</a>`:'미제공'}</dd></dl>
      <details data-section="timestamps"><summary>설비·운영 정보 갱신 시각</summary>
        <dl><dt>설비 원천 갱신</dt><dd>${formatTime(s.upstreamCheckedAt)}${s.upstreamCheckedAt?' KST':''}</dd><dt>운영상태 변경</dt><dd>${formatTime(s.operationChangedAt)}${s.operationChangedAt?' KST':''}</dd><dt>수집 확인</dt><dd>${formatTime(s.observedAt)} KST</dd></dl>
      </details>
      </section>
      ${comparison.button(s,e)}<div class="detail-actions"><a class="primary" href="${e(naverNav)}" target="_blank" rel="noopener noreferrer">네이버 길찾기 ↗</a><a href="${e(kakaoSearch)}" target="_blank" rel="noopener noreferrer">카카오맵 ↗</a><button data-action="share">공유</button></div><p class="micro">출처: <a href="https://www.h2nbiz.or.kr/rt/sch/rtSearch.do?tabNo=1" target="_blank" rel="noopener noreferrer">한국석유관리원 하잉 ↗</a><br>상태·대기대수는 수집 시점 기준</p></div>`;
  for(const item of content.querySelectorAll('details[data-section]')){
    item.open=expanded.has(item.dataset.section);
    if(focusSection===item.dataset.section)item.querySelector('summary').focus({preventScroll:true});
  }
  if(focusAction)content.querySelector(`[data-action="${focusAction}"]`)?.focus({preventScroll:true});
  scroller.scrollTop=scrollTop;
  $('detail-content').append(detailAdHost);detailAd.update(true);
  entityView?.show(s);
}
// A change of selection must not rebuild every card, reset the scroll anchor or reload ads.
function paintSelection(){
  const active=state.selected;
  for(const card of $('list').querySelectorAll('.station-card')){
    const current=active===card.dataset.id;
    if(current===card.classList.contains('selected'))continue;
    card.classList.toggle('selected',current);
    card.querySelector('.select-station')?.setAttribute('aria-pressed',String(current));
  }
  state.map?.setStations(state.rows,{selectedId:active,summaries:summaries()});
}
function selectStation(id,{focus=true,scroll=true}={}){
  if(focus)resultFit.cancel();
  const s=state.stations.find(row=>row.id===id);if(!s)return;
  if(workspace?.ui.root.dataset.mode==='list'){
    reading.capture(state.rows,id,workspace.scroller,findRow(id));
    focus=false;scroll=false;
  }
  focusBeforeDetail=document.activeElement;
  state.selected=id;workspace?.open(id);$('detail').hidden=false;detail(s);paintSelection();void updateSelected();
  const focusMap=()=>{if(focus)state.map?.focus(s,{zoom:Math.max(12,state.map.getZoom())});};
  requestAnimationFrame(focusMap);
  if(scroll)$('list').querySelector(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({block:'nearest'});
  history.replaceState(history.state,'',viewUrl(s));
}
function closeDetail({restoreFocus=false,leaveMap=false}={}){
  state.selected=null;workspace?.ui.closeDetail();$('detail').hidden=true;detailAd.update(false);

  paintSelection();
  const u=new URL(location.href);u.searchParams.delete('station');history.replaceState(history.state,'',u);
  if(reading.active)reading.restore(workspace.scroller,findRow,{retain:true,focus:row=>row.querySelector('.select-station')});
  else if(restoreFocus&&focusBeforeDetail?.isConnected)focusBeforeDetail.focus({preventScroll:true});
}
const resultFit=createResultFit($('map'),({center,zoom})=>{
  state.map?.setCenter(center,zoom,{preserveResults:true});
},{minZoom:5});
function searchVisibleArea(bounds){
  reading.reset();
  if(workspace?.ui.root.dataset.workspace==='saved')return;
  resultFit.cancel();
  state.bounds=bounds;filters.viewport=true;
  state.selected=null;workspace?.ui.closeDetail();$('detail').hidden=true;
  render({preserveScroll:false});
}
function nation({reset=false}={}){
  reading.reset();
  state.map?.cancelAreaSearch?.();
  resultFit.cancel();
  if(reset){clearTimeout(searchTimer);districts.set('');filters.sort=$('sort').value='name';filters.keyword='';filters.region='';filters.pressure='';filters.maxPrice='';filters.open=false;filters.favorite=false;filters.vehicle='car';$('keyword').value='';$('region').value='';$('vehicle').value='car';$('pressure').value='';$('max-price').value='';$('open-only').checked=false;$('favorites-only').checked=false;}
  if(!reset){filters.viewport=false;state.bounds=null;}
  state.selected=null;workspace?.ui.closeDetail();$('detail').hidden=true;
  if(reset){render({preserveScroll:false});return;}
  const view=fittedView(state.stations,$('map').clientWidth,$('map').clientHeight);
  const baseZoom=view?.zoom||6;
  const initialZoom=matchMedia('(max-width:1000px)').matches?Math.min(19,baseZoom+2):baseZoom;
  state.map?.setCenter(view?.center||{lat:36.1,lng:127.75},initialZoom);render({preserveScroll:false});
}
function search({move=false}={}){
  reading.reset();
  clearTimeout(searchTimer);
  if(filters.region!==$('region').value)districts.set('');
  resultFit.cancel();
  const fit=shouldFitResults(move?'region':'filter');
  filters.keyword=$('keyword').value;filters.region=$('region').value;filters.vehicle=$('vehicle').value;
  filters.pressure=$('pressure').value;filters.maxPrice=$('max-price').value;filters.open=$('open-only').checked;filters.favorite=$('favorites-only').checked;filters.sort=$('sort').value;
  if(fit){state.map?.cancelAreaSearch?.();filters.viewport=false;state.bounds=null;}
  render({preserveScroll:false});
  if(fit && workspace?.ui.root.dataset.workspace!=='saved')resultFit.request(state.rows);
}
let regionView, lastLocationError;
function bindRegionView(){
  regionView=createRegionFallback({
    host:$('map'),site:'hydrogenstation',
    read:()=>({...state.map.getCenter(),zoom:state.map.getZoom()}),
    enabled:()=>workspace?.ui.root.dataset.workspace!=='saved',
    retry:()=>locate(),help:()=>showLocationHelp(lastLocationError,{retry:()=>locate()}),
    move(p){
      resultFit.cancel();state.origin=null;
      state.map.setCenter({lat:p.lat,lng:p.lng},p.zoom);
      $('location-status').textContent=p.label;
      requestAnimationFrame(()=>searchVisibleArea(state.map.getBounds()));
    }
  });
}
async function locate({quiet=false}={}){
  const attempt=regionView?.begin();
  const recover=error=>{
    if(quiet&&initialScopeCancelled)return;
    lastLocationError=error;
    if(!quiet||(!filters.region&&!filters.keyword&&!state.selected))regionView?.restore(attempt);
  };
  resultFit.cancel();
  if(!navigator.geolocation){$('location-status').textContent='위치 기능을 지원하지 않는 브라우저';recover({reason:'unsupported'});return false;}
  $('location-status').textContent='현재 위치와 위치 권한 확인 중';
  $('locate').disabled=true;$('locate').textContent='위치 확인 중…';
  return new Promise(resolve=>navigator.geolocation.getCurrentPosition(position=>{
    if(quiet&&initialScopeCancelled){
      $('locate').disabled=false;$('locate').textContent='◎ 내 위치';
      $('location-status').textContent='선택한 조회 조건 유지';resolve(false);return;
    }
    state.origin={lat:position.coords.latitude,lng:position.coords.longitude};
    districts.set('');filters.viewport=true;filters.region='';$('region').value='';filters.sort='distance';$('sort').value='distance';
    state.map?.locate(state.origin);state.map?.setCenter(state.origin,matchMedia('(max-width:1000px)').matches?13:12);render({preserveScroll:false});
    $('locate').disabled=false;$('locate').textContent='◎ 내 위치';$('location-status').textContent='위치 권한 허용됨, 현재 위치 기준 표시';resolve(true);
  },error=>{$('locate').disabled=false;$('locate').textContent='◎ 내 위치';$('location-status').textContent=error.code===1?'위치 권한 거부됨':'현재 위치 확인 실패';recover(error);resolve(false);},{enableHighAccuracy:false,timeout:10000,maximumAge:60000}));
}

async function initializeLocation(){
  if(!navigator.geolocation){await locate({quiet:true});return;}
  if(navigator.permissions){
    try{const permission=await navigator.permissions.query({name:'geolocation'});$('location-status').textContent=`위치 권한 ${permission.state==='granted'?'허용됨':permission.state==='denied'?'거부됨':'확인 필요'}`;permission.addEventListener?.('change',()=>{$('location-status').textContent=`위치 권한 ${permission.state==='granted'?'허용됨':permission.state==='denied'?'거부됨':'확인 필요'}`;});}catch{}
  }
  if(!initialScopeCancelled)await locate({quiet:true});
}
async function refresh({initial=false}={}){
  if(refreshTask)return refreshTask;
  $('refresh').disabled=true;$('refresh').textContent='확인 중…';
  refreshTask=(async()=>{
    try{
      const data=await loadDataset(config.dataBaseUrl||'./data');
      const stamp=Date.parse(data.manifest.generatedAt);
      if(!Number.isFinite(stamp)||stamp>Date.now()+120000||stamp<Date.parse(state.manifest?.generatedAt))
        throw new Error('수집 시각을 확인할 수 없어 이전 자료를 유지합니다.');
      Object.assign(state,{stations:data.stations.map(applyDirect),manifest:data.manifest,collection:data.collection});
      render();
      if(state.selected){const selected=state.stations.find(s=>s.id===state.selected);if(selected)detail(selected);else closeDetail();}
      if(data.collection?.outcome==='failure')toast('최근 수집이 실패해 마지막 정상 데이터를 표시합니다. 수집현황을 확인해 주세요.');
    }catch(error){
      if(!state.stations.length){$('list').innerHTML=`<div class="empty"><h2>데이터를 불러오지 못했어요</h2><p>${e(error.message)}</p><button data-action="retry">다시 시도</button><p><a href="${entityEntry?'./new/':'./'}data-status.html">수집현황 확인 ↗</a></p></div>`;$('list').setAttribute('aria-busy','false');}
      else toast('최신 파일을 확인하지 못해 이전 데이터를 유지합니다.');
    }finally{$('refresh').disabled=false;$('refresh').textContent='새로고침';refreshTask=null;}
  })();
  return refreshTask;
}

$('search-form').addEventListener('submit',event=>{event.preventDefault();clearTimeout(searchTimer);search({move:true});});
$('keyword').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>search({move:true}),350);});
for(const id of ['region','vehicle','pressure','max-price','open-only','favorites-only','sort'])$(id).addEventListener('change',()=>{if(id==='sort'&&$('sort').value==='distance'&&!state.origin)toast('현재 위치가 없어서 지도 중심 기준 직선거리로 정렬합니다.');search({move:id==='region'});});
const domainDefaults={vehicle:'car',pressure:'','max-price':'','open-only':false,'favorites-only':false};
const field=id=>typeof domainDefaults[id]==='boolean'?'checked':'value';
const readDomain=(prefix='')=>Object.fromEntries(Object.keys(domainDefaults).map(id=>[id,$(prefix+id)[field(id)]]));
function writeDomain(prefix,values){
  for(const [id,value] of Object.entries(values))$(prefix+id)[field(id)]=value;
}
for(const id of ['vehicle','pressure'])$('draft-'+id).replaceChildren(...Array.from($(id).options,o=>o.cloneNode(true)));
const domain=bindFilterDraft($('hydrogenFilters'),{
  read:()=>readDomain(),write:v=>writeDomain('draft-',v),values:()=>readDomain('draft-'),
  defaults:()=>domainDefaults,reset:$('resetHydrogen'),submit:$('submitHydrogen'),
  apply:values=>{
    if(!$('draft-max-price').reportValidity())return false;
    writeDomain('',values);search();
  }
});
$('dismissHydrogen').onclick=()=>$('hydrogenFilters').close();
$('more-filters').addEventListener('click',domain.open);
$('reset').addEventListener('click',()=>nation({reset:true}));$('nation').addEventListener('click',()=>{filters.region='';$('region').value='';nation();});
$('locate').addEventListener('click',()=>locate());$('refresh').addEventListener('click',()=>{void refresh();void updateSelected();});
$('map-type-toggle').addEventListener('click',()=>{if(!state.map?.supportsMapType?.())return;const next=state.map.getMapType?.()==='satellite'?'normal':'satellite';if(state.map.setMapType?.(next)){const satellite=next==='satellite';$('map-type-toggle').setAttribute('aria-pressed',String(satellite));$('map-type-toggle').textContent=satellite?'일반 지도':'위성 지도';}});
$('mobile-map-layer').addEventListener('click',()=>$('map-type-toggle').click());
$('mobile-map-restore').addEventListener('click',()=>workspace.ui.setMode('map'));
$('mobile-map-share').addEventListener('click',async()=>{
  const station=state.stations.find(s=>s.id===state.selected);
  const url=viewUrl(station);
  openLinkActions(document,{title:station?station.name+' · 수소한눈':'수소한눈 지도',url});
});
$('view-toggle').addEventListener('click',()=>{
  if(workspace){workspace.ui.setMode('list');return;}
  const expanded=document.body.classList.toggle('list-expanded');$('view-toggle').setAttribute('aria-pressed',String(expanded));$('view-toggle').textContent=expanded?'지도 크게':'목록 크게';setTimeout(()=>state.map?.resize(),50);
});
$('list').addEventListener('click',event=>{
  const favorite=event.target.closest('[data-favorite]');if(favorite){const id=favorite.dataset.favorite;toggleCollectionId(favorites,id);saveFavorites();render();return;}
  const selected=event.target.closest('[data-select]');if(selected&&!selected.classList.contains('hn-row')){selectStation(selected.dataset.select);return;}
  const action=event.target.closest('[data-action]')?.dataset.action;if(action==='nation')$('nation').click();if(action==='retry')refresh();
});
$('detail').addEventListener('click',async event=>{
  const action=event.target.closest('[data-action]')?.dataset.action;
  if(action==='close')closeDetail({restoreFocus:true});
  if(action==='copy-address'){
    const address=state.stations.find(row=>row.id===state.selected)?.address;
    if(!address)return;
    try{await navigator.clipboard.writeText(address);toast('주소를 복사했습니다.');}
    catch{window.prompt('주소를 선택해 복사하세요.',address);}
  }
  if(action==='share'){
    const station=state.stations.find(s=>s.id===state.selected);if(!station)return;
    openLinkActions(document,{title:station.name+' · 수소충전소',url:viewUrl(station)});
  }
});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!$('detail').hidden)closeDetail({restoreFocus:true});});

const controlsBox=document.createElement('div');
controlsBox.className='service-controls';
document.querySelector('.sidebar').append(controlsBox);
for(const node of document.querySelectorAll('.search-panel,.search-controls,.results-heading,#resultNotice,.list-meta,.map-topbar,.map-top,.map-search,.power-legend,.map-legend'))controlsBox.append(node);
controlsBox.querySelector('form').classList.add('search-form-hidden');
const cardView=createComparisonView();
let savedKind='favorites';
const stationRecord=s=>({id:String(s.id),name:s.name,address:s.address||'',point:{lat:s.lat,lng:s.lng},
  pressure:s.pressureLabel,vehicle:s.vehicleLabel,summary:s.pricePerKg>0?priceText(s)+'원/kg':'가격 미확인'});
const care={
  savedOpener:'.select-station',savedCard:s=>{
    const status=statusOf(s),rank=state.priceRanks.get(String(s.id))
    return {name:s.name,address:s.address,
      metrics:[['충전 요금',hasPrice(s)?priceText(s)+'원/kg':priceText(s)],['대기 차량',status.queue===null?null:status.queue+'대'],
        ['충전 압력',s.pressureLabel],['오늘 운영',todayHours(s)]],
      tags:[status.label,s.vehicleLabel,rank&&'최저가 '+rank+'위',state.origin?distanceKm(state.origin,s).toFixed(1)+' km':s.region]}
  },
  layout:true,collectionMenu:true,quick:true,cardParts:{title:'.select-station h2',subtitle:'.address',facts:'.card-bottom',secondary:'.card-facts'},
  record:stationRecord,count:()=>state.rows.length,
  metrics:rows=>[['영업 확인',rows.filter(s=>statusOf(s).tone==='available').length+'곳'],['가격 확인',rows.filter(hasPrice).length+'곳']],
  compared:()=>comparison.compared().map(stationRecord),
  favoriteCount:()=>favorites.size,savedKind:()=>savedKind,
  switchSaved:kind=>{savedKind=kind;render()},
  fields:[{label:'충전 압력',value:r=>r.pressure},{label:'차량',value:r=>r.vehicle}]
};
$('list').addEventListener('comparisonchange',()=>render());
workspace=mountWorkspace({
  onListReady:port=>{if(!state.selected&&reading.retained)reading.reapply(port,findRow)},
  modeChanged:mode=>{if(mode==='map')reading.reset()},
  care,
  extraMenu:[{label:'전기차 충전소',icon:'external',run:()=>document.querySelector('.topbar .sibling')?.click()}],
  findLabel:'충전소찾기',compareSelector:'[data-station-compare]',favoriteSelector:'.card-save,[data-favorite]',
  shortcuts:[['지역','locate','#region'],['차종','filter','#vehicle'],['정렬','list','#sort']],
  info:()=> '충전소 '+$('result-count').textContent+'곳',
  actions:[
    {label:'전화',icon:'phone',selector:'a[href^="tel:"]'},
    {label:'길찾기',icon:'directions',selector:'.detail-actions a.primary'},
    {label:'공유',icon:'share',selector:'[data-action="share"]'},
    {label:'담기',icon:'plus',selector:'[data-station-compare]',active:'담김'}
  ],
  history:true,
  host:document.querySelector('main.workspace'),title:'수소한눈',map:()=>state.map,
  list:$('list'),input:$('keyword'),searchForm:$('search-form'),detail:$('detail'),
  actionSelector:'.select-station',select:selectStation,close:()=>{if(state.selected)closeDetail()},
  controls:{
    fit:()=>$('nation').click(),
    plus:()=>document.querySelector('[data-map-zoom="1"]')?.click(),
    minus:()=>document.querySelector('[data-map-zoom="-1"]')?.click(),
    locate:()=>$('locate').click(),research:()=>{const b=state.map?.getBounds();if(b){state.map.cancelAreaSearch();searchVisibleArea(b)}},layers:api=>{
      $('map-type-toggle').click();
      api.root.querySelector('[data-action=layers]').setAttribute('aria-pressed',String(state.map?.getMapType?.()==='satellite'));
    },share:()=>openLinkActions(document,{title:'수소한눈 지도',url:viewUrl()})},
  refresh:()=>refresh(),
  onScrollSelect:id=>state.map?.setStations(state.rows,{selectedId:id,summaries:summaries()}),
  workspace:()=>{reading.reset();render({preserveScroll:false})},
  viewChanged:mode=>{$('list').dataset.density=mode==='compact'?'simple':mode},
  menu:[
    {label:'다시 불러오기',icon:'refresh',run:()=>refresh()},
    {section:'help',label:'수집 현황',icon:'list',run:()=>location.assign(entityEntry?'./new/data-status.html':'./data-status.html')},
    {section:'help',label:'개인정보 처리방침',icon:'report',run:()=>location.assign(entityEntry?'./new/privacy.html':'./privacy.html')}],
  filters:controlsBox,canvas:document.querySelector('.map-section'),rowSelector:'.station-card',
  footer:document.querySelector('.sidebar-footer'),
  compare:()=>document.querySelector('.station-views [data-open]').click()
});
if(entityUI){
  entityView=entityProfile.connect(entityUI,{workspace,comparison,$,state,formatTime,directNote,favorites,changeFavorite:id=>{toggleCollectionId(favorites,id);saveFavorites();render()}});
  $('list').addEventListener('entitycollection',entityView.refresh);
}

// Once the reader moves on, periodic updates must not pull them back.
const releaseReading=()=>{if(reading.retained)reading.reset()};
for(const type of ['wheel','touchmove','pointerdown','focusin']){
  workspace.scroller.addEventListener(type,event=>{
    if(type!=='focusin'||event.target.matches(':focus-visible')&&event.relatedTarget&&workspace.scroller.contains(event.relatedTarget))releaseReading();
  },{passive:true});
}
workspace.scroller.addEventListener('keydown',event=>{
  if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key))releaseReading();
});
$('districtSelect').addEventListener('change',event=>{
  districts.set(event.target.value);search({move:Boolean(districts.value)});
});
discoveryRail=mountDiscoveryRail(workspace.ui,{
  openFilters:domain.open,filterCount:()=>Object.entries(readDomain()).filter(([key,value])=>domainDefaults[key]!==value).length,
  applySearch:({query,region,district})=>{
    $('keyword').value=query;
    $('region').value=region;
    districts.set(region===filters.region?district||'':'');
    search({move:true});
  },
  openPlace:text=>placeTools.open(text),
  region:$('region'),district:$('districtSelect'),input:$('keyword'),sort:$('sort'),
  total:$('result-count'),reset:()=>nation({reset:true}),submit:()=>$('search-form').requestSubmit(),
  share:()=>openLinkActions(document,{title:'수소한눈 지도',url:viewUrl()})
});
attachFilterShell({
  panel:$('hydrogenFilters'),header:$('hydrogenFilters').querySelector('header'),
  footer:$('hydrogenFilters').querySelector('footer'),submit:$('submitHydrogen'),
  triggers:document.querySelectorAll('#more-filters,.hn-filterrow [data-action=filter],.hn-care-shortcuts button:first-child,.hn-bottomnav button[aria-label="필터"]')
});
const placeTools=mountSearchTools(document,{
  searchForm:workspace.ui.root.querySelector('.hn-search'),
  search:createPlaceSearch({getMaps:()=>window.naver?.maps,
    local:()=>state.stations.map(row=>({label:row.address,point:row}))}),
  onVoice:text=>{document.querySelector('dialog.hn-discovery-dialog[open]')?.close();$('keyword').value=text;$('search-form').requestSubmit()},
  onPlace:({point})=>{
    if(!state.map){toast('지도 준비 후 다시 시도하세요.');return false}
    document.querySelector('dialog.hn-discovery-dialog[open]')?.close();
    clearTimeout(searchTimer);resultFit.cancel();state.map.cancelAreaSearch();
    $('keyword').value=filters.keyword='';$('region').value=filters.region='';districts.set('');
    workspace.ui.setWorkspace('search');workspace.ui.setMode('map');
    state.origin=null;state.map.setCenter(point,13);
    requestAnimationFrame(()=>searchVisibleArea(state.map.getBounds()));
  }
});
publicLists=connectLists({root:workspace.ui.root,site:'hydrogenstation',title:'수소한눈',compared:care.compared,details:selectStation});
comparison.mountOverlay(workspace.ui.root);
await refresh({initial:true});
publicLists.receive(state.stations);
try{
  state.map=await createMap({container:$('map'),config,onSelect:id=>selectStation(id),onBackgroundClick:()=>{if(state.selected)closeDetail();},onBoundsChange:(bounds,context)=>{
    if(workspace?.ui.root.dataset.workspace==='saved')return;
    if(context?.source==='user'){keepUserScope();return searchVisibleArea(bounds);}
    if(state.origin&&filters.viewport&&context?.source==='programmatic'){
      state.bounds=bounds;render({preserveScroll:false});return;
    }
    if(!state.origin&&filters.sort==='distance')render();
  },onError:error=>toast(error.message)});
  $('map-type-toggle').hidden=!state.map?.supportsMapType?.();
  $('mobile-map-layer').hidden=!state.map?.supportsMapType?.();

  bindRegionView();
  const shared=params.get('station');
  if(shared){const s=state.stations.find(row=>row.id===shared);if(s){filters.vehicle='';$('vehicle').value='';selectStation(shared,{scroll:false,focus:!sharedView});}else toast('공유된 충전소를 현재 수집 목록에서 찾지 못했습니다.');}
  if(sharedView){
    state.map.setCenter(sharedView.center,sharedView.zoom);
    const area=readSearchArea(params.get('area'));
    if(!shared&&params.get('mapType')==='satellite'&&state.map.supportsMapType?.()&&state.map.getMapType?.()!=='satellite'){
      $('map-type-toggle').click();
      workspace.ui.root.querySelector('[data-action=layers]')?.setAttribute('aria-pressed',String(state.map.getMapType?.()==='satellite'));
    }
    if(area&&!shared)searchVisibleArea(area);
    else render(); // Initial rows loaded before the map existed. Publish them immediately.
  }
  else if(!shared){
    if(filters.region||filters.keyword||districts.value)search({move:true});
    else if(!initialScopeCancelled)nation();
    else render();
  }
  if(!shared&&!sharedView&&!initialScopeCancelled)await initializeLocation();
}catch(error){toast('지도 연결을 확인하지 못했습니다. 충전소 목록과 검색은 계속 이용할 수 있습니다.');}
document.addEventListener('visibilitychange',updateSelected);
setInterval(()=>{if(document.hidden)return;void updateSelected();render();if(state.selected){const s=state.stations.find(row=>row.id===state.selected);if(s)detail(s);}},60000);
let lastCheck=Date.now();
function checkVisible(){
  if(document.hidden||refreshTask||Date.now()-lastCheck<60000)return;
  lastCheck=Date.now();
  refresh();
}
document.addEventListener('visibilitychange',checkVisible);
window.addEventListener('pageshow',checkVisible);
setInterval(checkVisible,300000);

mountDiscoveryControls(document,{search:'#search-form [type=submit]',filter:'#more-filters'});
