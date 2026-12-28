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
  async open(){
    workspace.ui.setMode('list');
    filters.vehicle=$('vehicle').value='bus';
    filters.viewport=false;
    districts.set('');
    state.stations=[fixtureStation];
    render();
    const waitFor=async selector=>{
      const deadline=performance.now()+5000;
      while(!document.querySelector(selector)){
        if(performance.now()>deadline)throw Error('missing '+selector+' (rows '+state.rows.length+')');
        await new Promise(resolve=>requestAnimationFrame(resolve));
      }
      return document.querySelector(selector);
    };
    (await waitFor('.hn-row[data-id="test01"]')).click();
    await waitFor('.hn-detail[open] .hn-content #detail-content');
  },
  refresh(){detail({...fixtureStation,pricePerKg:9900});}
};
