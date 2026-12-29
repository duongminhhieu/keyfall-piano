// Small checkpoints are synchronous so a tab close need not wait for IndexedDB.
const Studio=(()=>{
  let current='',settings={},xml='',renderer,taps=[],generation=0
  const ids=['speed','level','split']
  const key=id=>'keyfall.progress.'+id
  const snapshot=()=>({t,A,B,settings,low:enabled(0),high:enabled(1),pedalOn,...Object.fromEntries(ids.map(k=>[k,$(k).value]))})
  function save(){
    if(!current)return false
    try{localStorage.setItem(key(current),JSON.stringify(snapshot()));return true}
    catch{$('saveBtn').textContent='Lỗi lưu';return false}
  }
  function leave(){
    save()
    current=''
  }
  function restore(id,checkpoint){
    let p={}
    try{p=JSON.parse(localStorage.getItem(key(id)))||{}}catch{}
    if(checkpoint)p=checkpoint
    for(const k of ids){
      const value=p[k]??(k==='split'?0:prefs[k])
      if([...$(k).options].some(o=>o.value===String(value)))$(k).value=value
    }
    rate=+$('speed').value
    const preset={twinkle:80,joy:90,bells:104,bach:100,flower:135,alice:115.83,viva:120}
    settings=p.settings||{bpm:preset[id]||100,meter:4,offset:+songNow().notes[0][1].toFixed(2),grid:4,fifths:id==='flower'?5:0,markPedal:false}
    prepare()
    current=id
    $('low').ariaPressed=String(p.low!==false)
    $('high').ariaPressed=String(p.high!==false)
    pedalOn=p.pedalOn!==false
    $('pedal').ariaPressed=String(pedalOn)
    if(Number.isFinite(p.A)&&p.A>=0&&p.A<duration){
      A=p.A
      if(p.B>A+.09&&p.B<=duration)B=p.B
    }
    showLoop()
    refreshHands()
    seek(p.t||0)
    paintFavorite()
  }
  function paintFavorite(){
    const o=library.selectedOptions[0]
    o.text=(settings.star?'★ ':'')+songNow().title
    $('favorite').textContent=settings.star?'★ Đã thích':'☆ Yêu thích'
  }
  addEventListener('pagehide',save)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)save()})
  setInterval(()=>{if(playing)save()},5000)
  for(const event of ['change','click'])document.addEventListener(event,save)
  // A late database commit must not overwrite newer import errors.
  let revision=0
  function report(msg){
    $('statusSave').textContent=msg
    return ++revision
  }
  async function persist(){
    const pending=report('Đang lưu…')
    const id=current,checkpoint=save(),ok=await keep(id)&&checkpoint
    if(id===current&&pending===revision)report(ok?'Đã lưu trên trình duyệt này · '+fmt(t):'Không lưu được. Hãy tải bài về máy.')
  }
  $('savePiece').onclick=persist
  $('favorite').onclick=()=>{settings.star=!settings.star;paintFavorite();persist()}
  $('closeStudio').onclick=()=>$('studio').close()
  $('resumePiece').onclick=()=>{$('studio').close();setPlay(true)}
  $('beginPiece').onclick=()=>{loop(true);seek(0);$('studio').close()}
  function download(data,ext,type){
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([data],{type}))
    a.download=songNow().title.replace(/[^\p{L}\p{N} ._-]/gu,'_')+ext
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
  }
  $('downloadPiece').onclick=()=>{
    const {title,notes,original,pedals,duration}=songNow()
    download(JSON.stringify({version:1,song:{title,notes,original,pedals,duration},progress:snapshot()}),'.keyfall.json','application/json')
  }
  function copy(song,progress){
    const id='session'+crypto.randomUUID()
    register(id,song.title,song)
    choose(id,progress)
    open(false)
  }
  $('renamePiece').onclick=()=>{
    const title=$('newName').value.trim()
    if(!title)return report('Hãy nhập tên bài.')
    if(!isImported(current))return copy({...structuredClone(songNow()),title},snapshot())
    songNow().title=title
    paintFavorite()
    prepare(true)
    open(false)
  }
  $('openPiece').onclick=()=>$('pieceFile').click()
  function validate({version,song,progress:p}){
    const {title,notes,original,pedals,duration:d}=song
    const check=v=>{if(!v)throw Error()}
    check(version===1&&typeof title==='string'&&title.trim()&&title.length<=512&&Number.isFinite(d)&&d>0&&d<=610)
    for(const list of original===undefined?[notes]:[notes,original]){
      check(Array.isArray(list)&&list.length&&list.length<=30000)
      let prev=-1,cluster=0
      for(const row of list){
        check(Array.isArray(row)&&row.length>=3&&row.length<=5&&row.every(Number.isFinite))
        const [pitch,s,len,v=68,c=1]=row
        check(Number.isInteger(pitch)&&pitch>=21&&pitch<=108&&s>=0&&s>=prev&&s<d&&len>0&&len<=610&&v>=0&&v<=127&&c>=0&&c<=1)
        cluster=s-prev<.001?cluster+1:1
        check(cluster<=88)
        prev=s
      }
    }
    if(pedals!==undefined)check(Array.isArray(pedals)&&pedals.length<=5000&&pedals.every((r,i)=>Array.isArray(r)&&r.length===2&&r.every(Number.isFinite)&&r[0]>=0&&r[1]>r[0]&&r[1]<=d+1&&(!i||r[0]>=pedals[i-1][0])))
    check(Number.isFinite(p.t)&&p.t>=0&&p.t<=d&&[p.A,p.B].every(n=>n===null||Number.isFinite(n))&&(p.low===true||p.high===true))
    for(const k of ids)check([...$(k).options].some(o=>o.value===p[k]))
    check(validSettings(p.settings,d))
    for(const k of ['low','high','pedalOn'])check(typeof p[k]==='boolean')
    check(p.A===null?p.B===null:p.A>=0&&p.A<=d&&(p.B===null||p.B>p.A&&p.B<=d))
    return {title,notes,original,pedals,duration:d}
  }
  $('pieceFile').onchange=async e=>{
    const f=e.target.files[0]
    e.target.value=''
    if(!f)return
    try{
      if(f.size>8000000)throw Error()
      const data=JSON.parse(await f.text())
      copy(validate(data),data.progress)
    }catch{report('Tệp không hợp lệ. Chọn bản .keyfall.json dưới 8 MB.')}
  }
  const fields=['bpm','meter','offset','grid','fifths','markPedal']
  function validSettings(s,d){
    return Number.isFinite(s.bpm)&&s.bpm>=30&&s.bpm<=240&&[3,4].includes(s.meter)&&Number.isFinite(s.offset)&&s.offset>=0&&s.offset<=d&&[2,4].includes(s.grid)&&Number.isInteger(s.fifths)&&Math.abs(s.fifths)<=5&&typeof s.markPedal==='boolean'
  }
  const keysList='D♭/B♭m A♭/Fm E♭/Cm B♭/Gm F/Dm C/Am G/Em D/Bm A/F♯m E/C♯m B/G♯m'.split(' ')
  keysList.forEach((name,i)=>$('fifths').add(new Option(name,i-5)))
  let listening=false,timer
  function stopPreview(){
    clearTimeout(timer)
    if(listening)reset()
    listening=false
    $('audition').textContent='Nghe 8 ô đầu'
  }
  function invalidate(){
    stopPreview()
    $('audition').disabled=true
    generation++
    $('paper').hidden=true
    $('xmlFile').disabled=$('printScore').disabled=true
    $('sheetInfo').textContent='Bản ước lượng theo hai tay. Chỉnh BPM, giọng và phách đầu nếu vạch nhịp bị lệch. Pedal '+(songNow().pedals?'AI.':'gợi ý.')
  }
  function open(sheet){
    if(library.disabled)return say('Chờ phân tích xong hoặc dừng trước khi mở.')
    setPlay(false)
    $('piece').textContent=songNow().title+' · '+$('level').selectedOptions[0].text
    $('files').hidden=sheet
    $('sheet').hidden=!sheet
    $('studio').classList.toggle('wide',sheet)
    $('newName').value=songNow().title
    $('renamePiece').textContent=isImported(current)?'Đổi tên':'Lưu bản sao'
    $('resumePiece').textContent='Tập tiếp · '+fmt(t)
    taps=[]
    for(const k of fields){
      if(k==='markPedal')$(k).checked=settings[k]
      else $(k).value=k==='meter'?settings[k]+'/4':settings[k]
    }
    invalidate()
    if(!$('studio').open)$('studio').showModal()
    if(!sheet)persist()
  }
  $('studio').onclose=invalidate
  $('saveBtn').onclick=()=>open(false)
  $('sheetBtn').onclick=()=>open(true)
  function read(){
    const opt={...settings}
    for(const k of fields)opt[k]=k==='markPedal'?$(k).checked:parseFloat($(k).value)
    if(!validSettings(opt,duration))return false
    settings=opt
    save()
    return true
  }
  $('sheet').oninput=()=>{invalidate();read()}
  $('tapBeat').onclick=()=>{
    const now=performance.now()
    if(now-taps.at(-1)>2000)taps=[]
    taps.push(now)
    if(taps.length>8)taps.shift()
    if(taps.length>1){
      $('bpm').value=Math.round(60000*(taps.length-1)/(now-taps[0]))
      invalidate();read()
    }else $('sheetInfo').textContent='Gõ thêm theo nhịp bài…'
  }
  function loadRenderer(){
    if(!renderer)renderer=new Promise((resolve,reject)=>{
      const s=document.createElement('script')
      s.onload=resolve
      s.onerror=()=>{renderer=null;reject(Error())}
      s.src='/osmd.js'
      document.head.append(s)
    })
    return renderer
  }
  async function generate(sample){
    invalidate()
    const token=generation,info=$('sheetInfo'),frame=$('paper')
    if(!read()){info.textContent='Nhập BPM từ 30 đến 240 và phách đầu trong thời lượng bài.';return}
    const result=musicXML(songNow().title,notes,pedals,settings,sample)
    xml=result.xml
    $('audition').disabled=false
    $('audition').onclick=()=>{
      if(listening)return stopPreview()
      audio()
      const sec=60/settings.bpm/settings.grid
      const end=(settings.meter*8)*settings.grid
      for(const n of result.preview)tone(n.p,(Math.min(n.b,end)-n.a)*sec,n.a*sec)
      listening=true
      $('audition').textContent='Dừng nghe'
      timer=setTimeout(stopPreview,Math.max(...result.preview.map(n=>Math.min(end,n.b)))*sec*1000+250)
    }
    $('xmlFile').disabled=false
    info.textContent='Đang dàn trang…'
    try{
      await loadRenderer()
      if(token!==generation)return
      frame.hidden=false
      const doc=frame.contentDocument
      doc.open()
      doc.write('<!DOCTYPE html><style>body{margin:0}main{width:900px;margin:auto}svg{display:block;width:100%;height:auto}main>div{break-inside:avoid}main>div+div{break-before:page}@page{size:A4;margin:6mm}@media print{main{width:100%!important}main>div{width:100%!important;height:auto!important}svg{max-height:282mm}}</style><main></main>')
      doc.close()
      doc.title=songNow().title
      const display=new opensheetmusicdisplay.OpenSheetMusicDisplay(doc.querySelector('main'),{autoResize:false,pageFormat:'A4_P',drawPartNames:false})
      await display.load(xml)
      if(token!==generation)return
      display.render()
      doc.querySelector('main').style.width='clamp(600px,100%,900px)'
      // Keep long video titles inside the printable page.
      for(const label of doc.querySelectorAll('svg text')){
        if(label.textContent.length>24&&label.getComputedTextLength()>770){
          label.setAttribute('textLength','770')
          label.setAttribute('lengthAdjust','spacingAndGlyphs')
          label.setAttribute('x','65')
          label.setAttribute('text-anchor','start')
        }
      }
      $('printScore').disabled=false
      info.textContent=(sample?'Xem thử':'Cả bài')+' · '+result.count+' ô nhịp · '+result.drift+' nốt lệch lưới · '+result.merged+' nốt trùng đã gộp. Kiểm tra nhịp trước khi in.'
    }catch(err){
      console.error(err)
      if(token===generation)info.textContent='Không thể dàn trang. Bạn vẫn có thể tải MusicXML.'
    }
  }
  $('sample').onclick=()=>generate(true)
  $('generate').onclick=()=>generate(false)
  $('xmlFile').onclick=()=>download(xml,'.musicxml','application/vnd.recordare.musicxml+xml')
  $('printScore').onclick=()=>$('paper').contentWindow.print()
  return {restore,leave,save,forget(id){if(current===id)current='';try{localStorage.removeItem(key(id))}catch{}}}
})()
