const api='https://hydrogenstation-status.softm.workers.dev/api/status';
export function mergeStatus(station,result,now=Date.now()){
  const row=result?.station,time=Date.parse(result?.observedAt);
  if(result?.schemaVersion!==1||result.source!=='h2nbiz-public-map'||row?.id!==station.id||
     !Number.isFinite(time)||time>now+60000||now-time>120000||
     !['statusLabel','operationLabel','operationCode'].every(k=>typeof row[k]==='string')||
     !['waitingTotal','waitingCars','waitingBuses'].every(k=>row[k]===null||Number.isSafeInteger(row[k])&&row[k]>=0))throw Error('Invalid status');
  if(time<=Date.parse(station.observedAt))return station;
  const {statusLabel,operationLabel,operationCode,waitingCars,waitingBuses,waitingTotal}=row;
  return {...station,statusLabel,operationLabel,operationCode,waitingCars,waitingBuses,waitingTotal,
    observedAt:result.observedAt,direct:true};
}
export async function lookup(id){
  const url=new URL(api);
  url.searchParams.set('stationId',id);
  const response=await fetch(url,{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(40000)});
  if(!response.ok)throw Error('Status unavailable');
  return response.json();
}
