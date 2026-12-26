import os
from playwright.sync_api import sync_playwright
from test_keyfall import melody

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    page=browser.new_page(viewport={'width':1280,'height':820})
    errors=[]
    page.on('pageerror',lambda e:(errors.append(str(e)),print('ERROR',e,flush=True)))
    page.set_default_timeout(8000)
    page.goto(os.getenv('KEYFALL_TEST','http://127.0.0.1:8765/'))
    page.wait_for_function("document.querySelector('#library').value==='flower'")
    page.click('#nextNote')
    assert page.evaluate('t===1.5 && preview.size>=4')
    page.keyboard.press('Period')
    assert page.evaluate('t>1.5')
    page.click('#prevNote')
    page.evaluate('seek(62.9)')
    print(page.inner_text('#chord'),page.inner_text('#pedalRow'),flush=True)
    assert page.inner_text('#pedalAction')=='↓ Đạp'
    assert 'D♯3' in page.inner_text('#leftKeys') and 'D♯2' not in page.inner_text('#leftKeys')
    page.screenshot(path='.venv/review.png')
    page.click('#pedal')
    assert page.evaluate('!pedalOn && notes.every(n=>sounding(n)===n[2])')
    page.click('#pedal')
    page.click('#low')
    page.click('#high')
    assert page.evaluate('enabled(0)&&!enabled(1)')
    page.select_option('#split','65')
    assert page.evaluate('enabled(0)&&enabled(1)&&notes.every(n=>n[3]===(n[0]<65?0:1))')
    page.select_option('#split','0')
    page.select_option('#level','easy')
    page.select_option('#level','normal')
    page.click('#play')
    page.wait_for_timeout(400)
    assert page.evaluate('t>63')
    page.click('#loop')
    page.click('#forward')
    page.click('#loop')
    assert page.evaluate('B>A')
    page.select_option('#speed','0.5')
    for song in ['viva','alice','joy','bells','bach','flower','twinkle']:
        page.select_option('#library',song)
        assert page.evaluate('!playing && t===0 && A===null && B===null && groups.length>0')
        page.click('#nextNote')
        assert page.evaluate('preview.size>0')
    bars='''([pitch,at]) => {
        // Visible [bottom,top] edges, in px above the play line, down the middle of a key.
        seek(at)
        const dpr=devicePixelRatio,h=Math.floor((line-3)*dpr)
        const d=g.getImageData(Math.floor(keys[pitch]*unit*dpr),0,1,h).data,runs=[]
        for(let y=h-1,on=false;y>=0;y--){
            const bar=Math.max(d[y*4],d[y*4+1])>140
            if(bar!==on)bar?runs.push([y+1]):runs.at(-1).push(y+1)
            on=bar
        }
        return runs.map(r=>r.map(y=>line-y/dpr))
    }'''
    pixels='''([pitch,from,to]) => {
        // RGB rows between two heights above the play line.
        seek(0)
        const dpr=devicePixelRatio,y=Math.floor((line-to)*dpr),h=Math.ceil((line-from)*dpr)-y
        const d=g.getImageData(Math.floor(keys[pitch]*unit*dpr),y,1,h).data
        return Array.from({length:h},(_,i)=>[...d.slice(i*4,i*4+3)])
    }'''
    for width,height,dpr in [(1280,820,1),(375,800,1),(375,667,2),(320,480,3)]:
        view=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=dpr)
        view.on('pageerror',lambda e:errors.append(str(e)))
        view.goto(page.url)
        view.wait_for_function("document.querySelector('#library').value==='flower'")
        # Two hands, staggered releases, rings longer than the hold, a rest, a direct repeat, 40 ms notes.
        px=view.evaluate('''() => {
            notes=[[48,1,1,0,66,1],[52,1,.5,0,66,1.5],[72,1,.5,1,66,1.5],[76,1,1,1,66,1],
                [60,1,.3,1,66,.3],[60,1.5,.3,1,66,.3],[84,1,.3,1,66,.3],[84,1.3,.3,1,66,.3],
                [55,1,.04,0,66,.04],[67,1,.04,1,66,.04]]
            labels=false;duration=5;load()
            return line/5.1
        }''')
        near=lambda a,b:len(a)==len(b) and all(abs(x-y*px)<=1 for x,y in zip(a,b))
        for pitch,edge in {48:[1,2],52:[1,1.5],72:[1,1.5],76:[1,2]}.items():
            found=view.evaluate(bars,[pitch,0])
            assert len(found)==1 and near(found[0],edge),(width,pitch,px,found)
            assert abs(view.evaluate(bars,[pitch,.8])[0][0]-.2*px)<=1
            assert view.evaluate(bars,[pitch,1])[0][0]<=4  # The play line hides the last 3 px.
            assert view.evaluate(bars,[pitch,edge[1]-.2])
            assert not view.evaluate(bars,[pitch,edge[1]])
        found=view.evaluate(bars,[60,0])
        assert len(found)==2 and near(found[0],[1,1.3]) and near(found[1],[1.5,1.8]),(width,px,found)
        # A direct repeat has a light onset edge inside the second bar.
        assert max(min(c) for c in view.evaluate(pixels,[84,1.3*px,1.3*px+2]))>200
        # Very short notes keep the hand colour: teal has little red, purple little green.
        teal=max(c[1]-c[0] for c in view.evaluate(pixels,[55,px,1.04*px]))
        purple=max(c[2]-c[1] for c in view.evaluate(pixels,[67,px,1.04*px]))
        print('bars',width,height,dpr,'px/s',round(px,1),'hues',teal,purple,flush=True)
        assert teal>70 and purple>60,(width,teal,purple)
        view.close()
    page.click('#edit')
    page.locator('#editKeys select').last.select_option('62')
    page.click('#changes .primary')
    assert page.evaluate('songNow().notes.some(n=>n[0]===62 && n[1]===0)')
    page.click('#edit')
    page.click('#undoAll')
    assert page.evaluate('!songNow().notes.some(n=>n[0]===62 && n[1]===0)')
    page.fill('#url','https://www.youtube.com/watch?v=SDlGRhAXAYw&list=RDSDlGRhAXAYw&start_radio=1')
    page.click('#analyze')
    assert 'Viva La Vida' in page.inner_text('h1')
    page.set_viewport_size({'width':375,'height':800})
    page.screenshot(path='.venv/mobile.png',full_page=True)
    assert page.evaluate('document.body.scrollWidth<=375')
    page.set_input_files('#file',dict(name='test.wav',mimeType='audio/wav',buffer=melody()))
    page.wait_for_function('document.querySelector("#title").textContent==="test.wav"',timeout=30000)
    assert page.evaluate('notes.map(n=>n[0])')==[60,64,67]
    print(page.inner_text('#status'),page.inner_text('h1'),page.inner_text('#info'),flush=True)
    assert not errors,errors
    browser.close()
