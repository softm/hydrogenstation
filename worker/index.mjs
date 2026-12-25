// Only operational fields may leave the Worker. Never cache the provider response.
const base='https://www.h2nbiz.or.kr/rt/';
const cacheURL='https://hydrogenstation-status.softm.workers.dev/internal/v1';
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,48}$/.test(id);
const count=value=>/^\d{1,5}$/.test(String(value??'').trim())?Number(value):null;
const label=value=>typeof value==='string'&&/^[가-힣A-Za-z0-9 .\/()-]{1,30}$/.test(value.trim())?value.trim():'';
export function project(data){
  if(!Array.isArray(data)||!data.length||data.length>10000)throw Error('bad inventory');
  const stations=Object.create(null);
  for(const row of data){
    const id=row.chrstnMno;
    if(!validId(id)||Object.hasOwn(stations,id))throw Error('invalid id');
    const operationCode=/^\d{1,2}$/.test(String(row.operSttusCd))?String(row.operSttusCd):'';
    const operationLabel=label(row.operSttusNm);
    stations[id]={id,operationCode,operationLabel,statusLabel:label(row.waitVhcleAlge)||operationLabel||'상태 미확인',
      waitingTotal:count(row.waitVhcleAlgeCnt),waitingCars:count(row.waitCarAlgeCnt),waitingBuses:count(row.waitBusAlgeCnt)};
  }
  return stations;
}
export async function respond(request,cache,fetcher=fetch,now=Date.now){
  const origin=request.headers.get('Origin');
  const headers={'Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
  const reply=(status,body)=>Response.json({schemaVersion:1,...body},{status,headers});
  if(origin&&origin!=='https://softm.github.io')return reply(403,{code:'ORIGIN_DENIED'});
  if(origin)headers['Access-Control-Allow-Origin']=origin;
  const url=new URL(request.url);
  if(request.method!=='GET')return reply(405,{code:'GET_ONLY'});
  const health=url.pathname==='/api/health';
  if(!health&&url.pathname!=='/api/status')return reply(404,{code:'NOT_FOUND'});
  const id=url.searchParams.get('stationId');
  if(health?url.search.length:(!validId(id)||url.searchParams.size!==1))return reply(400,{code:'INVALID_REQUEST'});
  let stage='cache';
  try{
    const hit=await cache.match(cacheURL);
    let batch=hit&&await hit.json();
    const age=now()-Date.parse(batch?.observedAt);
    const cached=age>=0&&age<60000;
    if(!cached){
      stage='network';
      const response=await fetcher(base+'sts/inf/getAjaxChrstnList.do',{
        method:'POST',body:'{}',redirect:'error',signal:AbortSignal.timeout(35000),
        headers:{'User-Agent':'hydrogenstation/1.0 (+https://github.com/softm/hydrogenstation)',Accept:'application/json','Content-Type':'application/json',Referer:base+'sch/rtSearch.do?tabNo=1'}
      });
      stage='http-'+response.status;
      if(!response.ok||Number(response.headers.get('content-length'))>15000000)throw Error('upstream');
      stage='json';
      const payload=await response.json();
      stage='schema';
      const stations=project(payload.data);
      batch={stations,observedAt:new Date(now()).toISOString()};
      stage='store';
      await cache.put(cacheURL,Response.json(batch,{headers:{'Cache-Control':'public,max-age=60'}}));
    }
    const info={source:'h2nbiz-public-map',observedAt:batch.observedAt,cached};
    if(health)return reply(200,{...info,ready:true,count:Object.keys(batch.stations).length});
    if(!Object.hasOwn(batch.stations,id))return reply(404,{code:'NOT_FOUND'});
    return reply(200,{...info,station:batch.stations[id]});
  }catch{return reply(503,{ready:false,code:'SOURCE_UNAVAILABLE',stage,retryAfterSeconds:60});}
}
export default {fetch(request){return respond(request,caches.default)}};
