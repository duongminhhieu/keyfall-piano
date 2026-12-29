import os
from playwright.sync_api import sync_playwright
from xml.etree import ElementTree as ET

with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome',headless=True)
    page=browser.new_page(viewport={'width':1280,'height':820})
    errors=[]
    page.on('pageerror',errors.append)
    page.on('console',lambda m:print(m.text[:200],flush=True) if m.type=='error' else None)
    page.set_default_timeout(15000)
    page.goto(os.getenv('KEYFALL_TEST','http://localhost:8878'))
    page.wait_for_function('library.options.length===7')
    page.click('#forward')
    page.click('#saveBtn')
    page.set_input_files('#pieceFile',dict(name='bad.json',mimeType='application/json',buffer=b'{}'))
    page.wait_for_function('statusSave.textContent.includes("không hợp lệ")')
    with page.expect_download() as down:
        page.click('#downloadPiece')
    path=down.value.path()
    page.set_input_files('#pieceFile',str(path))
    page.wait_for_function('library.options.length===8')
    page.wait_for_function('statusSave.textContent.includes("Đã lưu")')
    page.reload()
    page.wait_for_function('library.value.startsWith("session") && t===5')
    for song in ['twinkle','flower']:
        page.select_option('#library',song)
        page.click('#sheetBtn')
        if song=='flower':
            page.check('#markPedal')
        page.click('#generate')
        page.wait_for_function('!sheetInfo.textContent.includes("Đang")')
        print(page.inner_text('#sheetInfo'),flush=True)
        assert page.is_enabled('#printScore')
        paper=page.frames[-1]
        # Render and check the same document used by the print button.
        assert paper.locator('svg').count()>=1
        pdf=browser.new_page()
        pdf.set_content(paper.content())
        pdf.pdf(path='.venv/'+song+'.pdf',prefer_css_page_size=True)
        pdf.close()
        page.screenshot(path='.venv/'+song+'.png')
        with page.expect_download() as down:
            page.click('#xmlFile')
        root=ET.parse(down.value.path())
        for m in root.findall('.//measure'):
            for staff in ('1','2'):
                assert sum(int(n.findtext('duration')) for n in m.findall('note') if n.find('chord') is None and n.findtext('staff')==staff)==16
        page.click('#closeStudio')

    page.set_viewport_size({'width':375,'height':800})
    page.click('#sheetBtn')
    page.select_option('#meter','3/4')
    page.click('#sample')
    page.wait_for_function('!printScore.disabled')
    assert '8 ô nhịp' in page.inner_text('#sheetInfo')
    assert page.evaluate('studio.scrollWidth===studio.clientWidth')
    page.click('#audition')
    page.click('#closeStudio')
    assert not errors,errors
