import {statusOf,priceText,hasPrice,todayHours,distanceKm} from './domain.js'
export function connect({mountEntityWorkspace,metric,badge,group,row,action,link},
  {workspace,comparison,$,state,formatTime,directNote,favorites,changeFavorite}){
  function describe(s,full){
    const status=statusOf(s),queue=status.queue==null?null:status.queue+'대'
    const km=state.origin?distanceKm(state.origin,s):null,rank=state.priceRanks.get(String(s.id))
    const common={title:s.name,subtitle:[rank&&'최저가 '+rank+'위',Number.isFinite(km)&&km.toFixed(1)+'km',s.address].filter(Boolean).join(' · '),address:s.address,category:'수소 충전소',
      selected:state.selected===s.id,favorite:favorites.has(s.id),compared:comparison.ids.includes(s.id),
      metrics:[metric('price','가격',hasPrice(s)?priceText(s)+'원/kg':null),metric('queue','대기 차량',queue),
        metric('status','운영 상태',status.fresh?status.label:'확인 필요')],
      badges:[badge(!status.fresh&&'갱신 지연','warning'),badge(s.vehicleLabel),badge(s.pressureLabel)]}
    if(!full)return common
    const days=['월','화','수','목','금','토','일','공휴일']
    const hours=Object.values(s.hours||{}).map((h,i)=>row(days[i],h.enabled===false?'정기 휴무':h.start&&h.end?h.start+' – '+h.end:null))
    const tel=String(s.phone||'').replace(/[^+0-9]/g,'')
    const nav=$('detail-content').querySelector('.detail-actions a.primary')
    return {...common,sections:[
      group('home','홈','이용 안내',[row('전화번호',s.phone),row('오늘 운영',todayHours(s)),
        row('가격 조회',s.priceObservedAt&&formatTime(s.priceObservedAt)+' KST'),row('상태 확인',s.observedAt&&formatTime(s.observedAt)+' KST'),
        row('상태 출처',directNote(s)),row('공지',s.notice)]),
      group('hours','운영','운영 상태와 시간',[row(status.fresh?'현재 상태':'이전 상태',status.previousLabel),
        row('대기 차량',queue),row('휴게 시간',s.breakTime?.start&&s.breakTime.end&&s.breakTime.start+' – '+s.breakTime.end),...hours]),
      group('equipment','설비','이용 차종과 설비',[row('차종',s.vehicleLabel),row('설비 표기 압력',s.pressureLabel),
        row('시설 유형',[s.stationType,s.equipmentType].filter(Boolean).join(' · ')),row('결제 방법',s.paymentMethod)])
    ],actions:[link('전화','phone','tel:'+tel),action('공유','share',()=>$('detail-content').querySelector('[data-action="share"]')?.click()),
      link('길찾기','directions',nav?.href,true)]}
  }
  return mountEntityWorkspace({list:$('list'),port:workspace.scroller,dialog:workspace.ui.root.querySelector('.hn-detail'),primary:'.select-station',
    describe,change:(kind,s)=>kind==='favorite'?changeFavorite(s.id):comparison.toggle(s.id,s.name),
    close:()=>workspace.ui.closeDetail(),shortcuts:[
      {label:'주소 복사',selector:'[data-action="copy-address"]',icon:'copy',click:true},
      {label:'갱신 이력',selector:'details[data-section="timestamps"]',icon:'report'},
      {label:'요일별 운영시간',selector:'details[data-section="hours"]',icon:'list'},
      {label:'카카오맵',selector:'a[href^="https://map.kakao.com/"]',icon:'map',click:true},
      {label:'하잉 원문',selector:'a[href^="https://www.h2nbiz.or.kr/"]',icon:'external',click:true}
    ],more:'운영 공지 · 갱신 이력 · 지도 앱'})
}
