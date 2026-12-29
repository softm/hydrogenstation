"""Run after npm run build. Uses bundled data only, without contacting map or ad services."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import threading
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=str(root / "dist")))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f"http://127.0.0.1:{server.server_port}/"
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_BIN"))
    for width in (1360, 390):
        page = browser.new_page(viewport={"width":width, "height":844}, service_workers="block")
        page.set_default_timeout(18000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(origin) else r.abort())
        page.goto(origin + "")
        add = page.locator(".station-card [data-station-compare]")
        add.first.wait_for(state="attached")
        # At every scale, changing rank or selection must not move the geographic point.
        page.wait_for_selector('#ev-map-adapter-styles',state='attached')
        delta=page.evaluate('''async()=>{
          const {markerHtml}=await import('./js/map.js');
          const host=document.createElement('div');
          host.className='ev-map-host';host.style.cssText='width:300px;height:200px;position:fixed;left:0;top:0;pointer-events:none;visibility:hidden';
          document.body.append(host);
          let error=0;
          try {
            for(const scale of ['dot','pin','name','detail'])for(const variant of ['normal','rank','selected','both']){
              const ranked=variant==='rank'||variant==='both', selected=variant==='selected'||variant==='both';
              host.dataset.markerScale=scale;
              host.innerHTML=markerHtml({station:{name:'검증'},id:'demo',rank:ranked?1:null,topRank:ranked?1:null,selected,available:1,total:2,count:'12,500',tone:'available',label:'정보'});
              const pin=host.querySelector('.ev-map-pin'),box=host.firstElementChild.getBoundingClientRect();
              const face=pin.querySelector('.hn-rank-face');
              if(Boolean(face)!==ranked || pin.getAttribute('aria-pressed')!==String(selected))throw Error('rank and selection');
              if(ranked && !face.getAnimations().some(a=>a.animationName==='hn-rank-hop'))throw Error('missing hop');
              for (const t of [0,222,240,680]) {
                for(const a of host.getAnimations({subtree:true})){a.pause();a.currentTime=t}
                const r=pin.getBoundingClientRect(),dot=scale==='dot'&&variant==='normal';
                error=Math.max(error,Math.abs(r.x+r.width/2-(box.x+box.width/2)),Math.abs((dot?r.y+r.height/2:r.bottom+6)-box.bottom));
              }
            }
            return error;
          }finally{host.remove()}
        }''')
        assert delta<=1,delta
        print('marker anchor',width,delta,flush=True)
        expect(page.locator('.service-ui[data-profile=hannun] .hn-canvas #map')).to_have_count(1)
        expect(page.locator('.service-ui .hn-row').first).to_be_attached()
        expect(page.locator('.hn-hud [data-action=fit]')).to_be_visible()
        expect(page.locator('.hn-mobile-filter')).to_have_count(3)
        expect(page.locator('.service-controls .hn-result-tools')).to_have_count(0)
        if width > 1000:
            expect(page.locator('.hn-discovery-reset:visible,#reset:visible,.hn-reset-filters:visible')).to_have_count(1)
            expect(page.locator('.hn-tools .hn-discovery-share')).to_be_visible()
            expect(page.locator('.hn-share [data-action=share]')).to_be_hidden()
        if width == 390:
            page.locator('.hn-filterrow [data-action=search]').click()
            sheet=page.locator('dialog.hn-discovery-dialog[open]')
            expect(sheet.locator('.hn-discovery-query')).to_be_focused()
            expect(sheet.locator('.hn-discovery-place')).to_be_visible()
            assert sheet.locator('.hn-discovery-region').bounding_box()['y'] < sheet.locator('.hn-discovery-query').bounding_box()['y']
            sheet.locator('strong button').first.click()
            page.locator('.hn-toggle').click()
            page.locator('.hn-menu button').filter(has_text='검색 조건').click()
            expect(page.locator('.service-filters')).to_be_visible()
            page.locator('.service-filters>button:last-child').filter(has_text='조회').click()
            page.locator('.hn-float button').first.click()
            expect(page.locator('.service-ui')).to_have_attribute('data-sheet','split')
        page.locator('.hn-segment [data-mode=list]').click()
        expect(page.locator('.hn-bottomnav button')).to_have_count(4)
        expect(page.locator('.hn-care-title').first).to_be_visible()
        if width==390:
            expect(page.locator('.hn-care-shortcuts button:visible')).to_have_count(3)
            expect(page.locator('.hn-tools .hn-discovery-select')).to_be_visible()
            expect(page.locator('.hn-care-shortcuts [aria-label^="정렬"]:visible')).to_have_count(0)
            page.locator('.hn-care-shortcuts button').nth(1).click()
            expect(page.locator('.service-filters')).to_be_visible()
            page.screenshot(path=f'review-{width}-filters.png')
            page.locator('.service-filters>button:last-child').filter(has_text='조회').click()
            expect(page.locator('.hn-bottomnav button[aria-label="필터"]')).to_be_hidden()
            trigger=page.locator('.hn-care-shortcuts button').first
            trigger.click()
            expect(page.locator('#hydrogenFilters')).to_be_visible()
            page.locator('#draft-pressure').select_option('700')
            page.keyboard.press('Escape')
            expect(page.locator('#pressure')).to_have_value('')
            trigger.click()
            page.locator('#draft-pressure').select_option('700')
            page.locator('#submitHydrogen').click()
            expect(page.locator('#pressure')).to_have_value('700')
            trigger.click()
            page.locator('#resetHydrogen').click()
            page.locator('#submitHydrogen').click()
            expect(page.locator('#pressure')).to_have_value('')
            expect(page.locator('#vehicle')).to_have_value('car')
            expect(page.locator('.hn-care-shortcuts')).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
        expect(page.locator('.hn-care-summary')).to_be_visible()
        page.screenshot(path=f"review-{width}-list.png")
        page.locator('.hn-views [data-view=compact]').click()
        page.locator('.hn-row').first.click()
        expect(page.locator('.hn-detail[open] .hn-content [data-station-compare]').first).to_be_attached()
        pane=page.locator('.hn-detail[open] .hn-content')
        expect(pane).to_be_visible()
        page.screenshot(path=f"review-{width}-detail.png")
        expect(page.locator('.hn-detail[open] .hn-bar strong')).not_to_be_empty()
        expect(pane.locator('.detail-head h2')).not_to_be_visible()
        expect(pane.locator('.h2-current .price')).to_be_visible()
        expect(pane.locator('.h2-visit dt')).to_have_count(4)
        expect(pane.locator('#direct-status')).to_be_visible()
        pane.locator('[data-section=timestamps] summary').click()
        expect(pane.locator('[data-section=timestamps] dl')).to_be_visible()
        rail=page.locator('.hn-detail[open] .hn-detail-actions')
        expect(rail).to_be_visible()
        expect(rail.get_by_role('button',name='공유',exact=True)).to_be_visible()
        expect(rail.get_by_role('button',name='담기',exact=True)).to_be_visible()
        page.locator('.hn-close').click()
        expect(page.locator('.hn-detail')).not_to_be_visible()
        # Overlap is valid. Neither removal may change the other membership.
        heart=page.locator('.station-card [data-service-action=favorite]').first
        tray=page.locator('.hn-care-tray')
        heart.click()
        expect(heart).to_have_attribute('aria-pressed','true')
        expect(add.first).to_have_attribute('aria-pressed','false')
        add.first.click()
        expect(tray).to_be_visible()
        tray.locator('.hn-compare-close').click()
        heart.click()
        expect(heart).to_have_attribute('aria-pressed','false')
        expect(add.first).to_have_attribute('aria-pressed','true')
        heart.click()
        add.first.click()
        expect(heart).to_have_attribute('aria-pressed','true')
        expect(add.first).to_have_attribute('aria-pressed','false')
        page.screenshot(path=f'review-{width}-favorite.png')
        heart.click()
        for i in range(2):
            add.nth(i).click()
            expect(add.nth(i)).to_have_attribute("aria-pressed","true")
            tray=page.locator(".service-ui > .hn-compare-tray")
            dock=page.locator(".service-ui > .hn-compare-restore")
            expect(tray).to_be_visible()
            expect(tray).to_have_css("position","absolute")
            if width==390:
                bar=page.locator('.hn-tools .hn-discovery-select').bounding_box()
                tray_box=tray.bounding_box()
                assert bar['y']+bar['height'] <= tray_box['y'], 'open compare tray covers result sort'
                assert tray_box['y']+tray_box['height'] <= page.locator('.hn-bottomnav').bounding_box()['y']+1
            expect(tray.locator(".hn-compare-item")).to_have_count(i+1)
            if width==390 and i==1:
                page.set_viewport_size({"width":740,"height":360})
                expect(tray).to_be_visible()
                side=tray.bounding_box()
                for selector in ['.hn-tools .hn-discovery-select','.hn-tools .hn-discovery-share']:
                    button=page.locator(selector)
                    expect(button).to_be_visible()
                    assert side['x']+side['width'] <= button.bounding_box()['x']+1, 'landscape compare overlaps '+selector
                page.set_viewport_size({"width":width,"height":844})
            expect(heart).to_have_attribute('aria-pressed','false')
            if i==1:
                page.screenshot(path=f"review-{width}-tray.png")
                tray.locator('.hn-compare-route').click()
                expect(page.locator('.hn-visit-dialog')).to_be_visible()
                page.keyboard.press('Escape')
                tray.locator('.hn-compare-report').click()
                expect(page.locator('.hn-report')).to_be_visible()
                page.keyboard.press('Escape')
            tray.locator(".hn-compare-close").click()
            expect(dock).to_be_visible()
            if width==390 and i==1:
                page.set_viewport_size({"width":740,"height":360})
                expect(dock).to_be_visible()
                side=dock.bounding_box()
                for selector in ['.hn-tools .hn-discovery-select','.hn-tools .hn-discovery-share']:
                    button=page.locator(selector)
                    expect(button).to_be_visible()
                    assert side['x']+side['width'] <= button.bounding_box()['x']+1, 'landscape compare overlaps '+selector
                page.set_viewport_size({"width":width,"height":844})
        page.locator(".hn-segment [data-mode=map]").click()
        expect(dock).to_be_visible()
        if width == 390:
            assert dock.bounding_box()["x"] > width / 2
        page.locator(".hn-segment [data-mode=list]").click()
        dock.click()
        tray.locator(".hn-compare-open").click()
        expect(page.locator(".station-compare")).to_be_visible()
        page.locator(".station-compare header button").click()
        page.locator('.hn-row').first.click()
        expect(tray).to_be_hidden()
        if width == 1360: expect(dock).to_be_visible()
        page.locator('.hn-close').click()
        expect(page.locator('.hn-row').first).to_be_focused()
        nav=page.locator('.hn-header .service-bar button:visible,.hn-bottomnav button:visible')
        fav=nav.filter(has_text='즐겨찾기')
        cmp=nav.filter(has_text='비교함')
        fav.click()
        tabs=page.locator('.hn-care-tabs button')
        expect(tabs).to_have_text(['즐겨찾기 0','비교함 2'])
        expect(tabs.first).to_have_attribute('aria-pressed','true')
        cmp.click()
        expect(tabs.last).to_have_attribute('aria-pressed','true')
        expect(page.locator('.station-card')).to_have_count(2)
        page.locator('.hn-care-actions button').filter(has_text='비교하기').click()
        expect(page.locator(".station-compare .hn-comparison-title")).to_have_count(2)
        page.locator(".hn-diff-bar button").click()
        expect(page.locator('.station-compare tr[data-diff="false"]:visible')).to_have_count(0)
        page.locator(".hn-comparison-remove").first.click()
        expect(page.locator(".station-compare .hn-comparison-title")).to_have_count(2)
        restore=page.locator('.station-compare [data-removed] .hn-comparison-remove')
        expect(restore).to_contain_text('다시 담기')
        restore.click()
        expect(restore).to_have_count(0)
        page.locator(".hn-comparison-remove").first.click()
        page.locator(".station-compare header button").click()
        page.locator('.hn-care-actions button').filter(has_text='비교하기').click()
        expect(page.locator(".station-compare .hn-comparison-title")).to_have_count(1)
        page.locator(".station-compare header button").click()
        heart.click()
        fav.click()
        expect(tabs.first).to_have_attribute('aria-pressed','true')
        expect(heart).to_have_attribute('aria-pressed','true')
        cmp.click()
        expect(tabs.last).to_have_attribute('aria-pressed','true')
        fav.click()
        expect(page.locator('.hn-care-actions')).to_be_visible()
        expect(page.locator('.hn-order-handle').first).to_be_visible()
        assert page.locator('.station-card').first.evaluate('''el=>{const r=el.querySelector(".hn-service-rank").getBoundingClientRect(), t=document.createRange();t.selectNodeContents(el.querySelector("h2"));return t.getBoundingClientRect().left>=r.right}''')
        page.locator('.hn-views [data-view=cards]').click()
        expect(page.locator('.hn-saved-body:visible .hn-saved-cell')).to_have_count(4)
        page.screenshot(path=f"review-{width}-favorite-card.png")
        cmp.click()
        expect(page.locator('.hn-saved-body:visible .hn-saved-cell')).to_have_count(4)
        page.screenshot(path=f"review-{width}-comparison-card.png")
        page.locator('.hn-views [data-view=compact]').click()
        fav.click()
        page.screenshot(path=f"review-{width}-saved.png")
        page.reload()
        expect(page.locator(".station-views [data-open]")).to_have_text("비교함 1")
        expect(page.locator('.hn-views [data-view="compact"]')).to_have_attribute("aria-pressed","true")
        assert not errors, errors
        page.close()
        print("PASS", width,flush=True)
    for width in (1440,390):
        page=browser.new_page(viewport={'width':width,'height':844},service_workers='block')
        page.add_init_script('''Object.defineProperty(navigator,'geolocation',{value:{
            getCurrentPosition:(ok,fail)=>{window.finishInitialLocation=()=>fail({code:1})}
        }})''')
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin) else r.abort())
        page.goto(origin)
        page.wait_for_function("typeof window.finishInitialLocation === 'function'")
        page.locator('.hn-filterrow [data-action=filter]' if width==390 else '.service-bar button:nth-child(3)').click()
        page.locator('#draft-pressure').select_option('700')
        page.locator('#submitHydrogen').click()
        read=lambda:page.locator('.station-card').evaluate_all('(nodes)=>nodes.map(n=>n.dataset.id)')
        ids=read()
        assert ids
        page.evaluate('finishInitialLocation()')
        page.locator('.hn-segment [data-mode=list]').click()
        page.wait_for_timeout(980)
        assert read()==ids
        page.close()
        print('PASS delayed location',width,len(ids),flush=True)
    browser.close()
server.shutdown()
