const fixtureStation = {
  id:'test01',name:'시험 충전소',region:'경기',address:'경기도 안양시',
  lat:37.39,lng:126.96,vehicles:['bus'],vehicleLabel:'버스',waitingTotal:0,
  statusLabel:'영업중',observedAt:'2000-01-01T00:00:00Z'
};
window.detailFixture={
  root:'#detail-content',scroller:()=>$('detail-content').closest('.hn-content'),
  badge:'.notice [data-hn-badge="caution"]',target:'details.hours summary',
  expected:[['.status-tag','갱신 지연'],['.notice','현재 상태 확인 필요'],
    ['.h2-visit','대기차량 수 미확인'],['.h2-visit','버스 전용']],
  open(){
    filters.vehicle='bus';
    state.stations=[fixtureStation];
    render();
    selectStation(fixtureStation.id);
  },
  refresh(){detail({...fixtureStation,pricePerKg:9900});}
};
