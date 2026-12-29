// Keep cached scores available even if the analysis service cannot access YouTube.
const isLocal=['localhost','127.0.0.1'].includes(location.hostname)
$('ai').onchange=()=>$('aiNote').hidden=!$('ai').checked
if(isLocal)$('aiLabel').hidden=true
const macOrigin='http://127.0.0.1:8765'
const canBridge=location.origin==='https://keyfall-piano.onrender.com'
const captureOK=!!(navigator.mediaDevices?.getDisplayMedia&&window.AudioWorkletNode)
const imported=new Map()
function openImport(open){
  $('import').hidden=!open
  $('importToggle').ariaExpanded=String(open)
}
$('importToggle').onclick=()=>{
  openImport($('import').hidden)
  if(!$('import').hidden)$('url').focus()
}
function linkError(text=''){
  $('urlError').textContent=text
  $('url').ariaInvalid=String(!!text)
}
$('url').oninput=()=>linkError()
let ytPlayer=null,videoKey=null,blocked=false,videoEpoch=0
if(!canBridge)$('provider').querySelector('[value="mac"]').remove()
if(!captureOK)$('provider').querySelector('[value="browser"]').remove()
$('routes').hidden=$('provider').options.length<2

function parseVideo(link){
  try{
    link=link.trim()
    const url=new URL(/^[a-z]+:\/\//i.test(link)?link:'https://'+link)
    if(!/^https?:$/.test(url.protocol))return null
    const path=url.pathname.split('/').filter(Boolean)
    let id
    if(url.hostname==='youtu.be')id=path[0]
    else if(/^(www\.|music\.|m\.)?youtube\.com$/.test(url.hostname)){
      if(path[0]==='watch')id=url.searchParams.get('v')
      else if(['shorts','embed','live'].includes(path[0]))id=path[1]
    }
    if(typeof id==='string'&&/^[a-zA-Z0-9_-]{11}$/.test(id))return id
  }catch{}
  return null
}
const watchURL=id=>'https://www.youtube.com/watch?v='+id
function closeVideo(){
  videoEpoch++
  ytPlayer?.destroy?.()
  ytPlayer=null
  const box=document.createElement('div')
  box.id='yt'
  $('embed').replaceChildren(box)
  $('embed').hidden=true
  $('watch').hidden=false
  $('watch').disabled=false
  $('instructions').textContent='Trên Chrome máy tính, chọn thẻ YouTube và bật chia sẻ âm thanh. Chỉ ghi nội dung bạn có quyền sử dụng.'
}
function videoFallback(id){
  videoKey=id
  $('sourceVideo').href=watchURL(id)
  $('localLink').href=macOrigin+'/#video='+id
  showOptions()
  $('otherWays').open=!captureOK
}
function embedVideo(){
  const epoch=++videoEpoch
  $('watch').disabled=true
  $('embed').hidden=false
  $('instructions').textContent='Đang mở trình phát YouTube…'
  function fail(){
    if(epoch===videoEpoch)$('otherWays').open=true
    if(epoch!==videoEpoch)return
    closeVideo()
    $('instructions').textContent='Không nhúng được video. Mở YouTube ở thẻ mới rồi chọn Ghi âm thẻ.'
  }
  function mount(){
    if(epoch!==videoEpoch)return
    ytPlayer=new YT.Player('yt',{
      videoId:videoKey,playerVars:{playsinline:1,origin:location.origin},
      events:{
        onReady:()=>{
          if(epoch!==videoEpoch)return
          $('watch').hidden=true
          $('instructions').textContent='Nhấn Ghi âm thẻ, chọn chính thẻ Keyfall và bật chia sẻ âm thanh. Video sẽ phát từ đầu. Kiểm tra quảng cáo trước khi gửi.'
        },
        onError:fail,
        onStateChange:e=>{
          if(epoch===videoEpoch&&e.data===0)recording?.stop?.()
        }
      }
    })
  }
  if(window.YT?.Player)mount()
  else{
    window.onYouTubeIframeAPIReady=mount
    const script=document.createElement('script')
    script.src='https://www.youtube.com/iframe_api'
    script.onerror=fail
    document.head.append(script)
  }
  setTimeout(()=>{if(epoch===videoEpoch&&!$('watch').hidden)fail()},15000)
}
$('watch').onclick=embedVideo

const stop=text=>Object.assign(Error(text),{stopped:true})
async function requestScore(file,id,mac){
  const target=mac?macOrigin+'/local-video':'/analyze'
  const body=file||JSON.stringify({url:watchURL(id)})
  const headers={'X-Keyfall':'1','Content-Type':file?'application/octet-stream':'application/json'}
  let res,stopped=false,abort
  $('stopJob').onclick=()=>{stopped=true;abort.abort()}
  $('stopJob').hidden=false
  try{
  for(let attempt=0;attempt<2;attempt++){
    abort=new AbortController()
    const timer=setTimeout(()=>abort.abort(),mac||isLocal?900000:170000)
    try{
      res=await fetch(target,{method:'POST',headers,body,signal:abort.signal})
      if(![502,503,504].includes(res.status)||mac||file||attempt)break
    }catch(e){
      if(stopped)throw stop('Đã dừng chờ. Máy chủ có thể cần thêm một phút để kết thúc bài này.')
      if(mac||file||attempt||e.name==='AbortError')throw e
    }finally{clearTimeout(timer)}
    say('Kết nối bị ngắt. Đang kết nối lại với Keyfall…','busy')
    await new Promise(resolve=>setTimeout(resolve,1600))
    if(stopped)throw stop('Đã dừng phân tích.')
  }
  }finally{$('stopJob').hidden=true}
  if(!res.headers.get('Content-Type')?.includes('application/json'))
    throw Error('Máy chủ chưa sẵn sàng. Vui lòng thử lại sau một phút.')
  const data=await res.json()
  if(!res.ok){
    if(!isLocal&&!mac&&data.code==='verification')blocked=true
    throw Error(data.error||'Không phân tích được bản thu.')
  }
  return data
}
async function analyze(file,local=false){
  if(library.disabled && !(file&&file===clip))return
  const id=file?null:parseVideo($('url').value)
  if(!file&&!id){
    linkError('Link này không phải video YouTube. Ví dụ: youtube.com/watch?v=dQw4w9WgXcQ')
    $('url').focus()
    return
  }
  linkError()
  const method=local?'mac':$('provider').value
  const mac=!file&&method==='mac'&&canBridge
  const wasClip=!!file&&file===clip
  clearClip()
  setPlay(false)
  library.disabled=$('ai').disabled=$('analyze').disabled=$('upload').disabled=$('provider').disabled=true
  say((isLocal||mac)?'Đang xử lý trên máy tính. Bản dài có thể mất vài phút.':'Đang phân tích. Máy chủ có thể cần một phút để khởi động.','busy')
  try{
    if(id&&Object.hasOwn(catalog,id)){
      choose(await openScore(id))
      openImport(false)
      return
    }
    if(id&&imported.has(id)&&method==='auto'){
      choose(imported.get(id))
      openImport(false)
      return
    }
    if(id&&(method==='browser'||(method==='auto'&&blocked&&captureOK))){
      say('Phân tích từ âm thanh phát trong trình duyệt.')
      videoFallback(id)
      embedVideo()
      return
    }
    const data=file&&$('ai').checked?await browserPiano(file):await requestScore(file,id,mac)
    data.title=data.title||(wasClip?'Bản thu từ thẻ':file?.name)||'YouTube'
    const key='session'+Date.now()
    register(key,data.title,data)
    if(id)imported.set(id,key)
    choose(key)
    openImport(false)
    const kept=await keep(key,id)
    say('Đã thêm “'+data.title+'” vào thư viện.'+(kept?'':' Trình duyệt không cho lưu nên bài sẽ mất khi tải lại trang.'),kept?'ok':'error')
  }catch(e){
    const network=e instanceof TypeError||e.name==='AbortError'
    let text=network?(mac?
      'Chưa kết nối được máy Mac. Mở Start Keyfall.command hoặc dùng bản cục bộ bên dưới.':
      'Mất kết nối với Keyfall. Kiểm tra mạng rồi thử lại.'):
      e.message
    if(id&&!captureOK&&!e.stopped)text+=' Bạn có thể dùng Tải âm thanh, hoặc mở Keyfall bằng Chrome trên máy tính.'
    say(text,e.stopped?'info':'error')
    if(id&&!e.stopped){
      videoFallback(id)
      if(blocked&&!mac&&captureOK){
        say('YouTube chặn máy chủ tải video này. Ghi lại âm thanh ngay trong trình duyệt để tiếp tục.','error')
        embedVideo()
      }
    }else if(wasClip){
      // Do not lose several minutes of recording on a transient upload failure.
      clip=file
      $('review').src=URL.createObjectURL(file)
      $('fallback').hidden=$('review').hidden=$('captureBox').hidden=false
      $('bridge').hidden=true
      $('capture').textContent='Gửi lại bản thu'
    }
  }finally{
    library.disabled=$('ai').disabled=$('analyze').disabled=$('upload').disabled=$('provider').disabled=false
  }
}
document.querySelector('#import form').onsubmit=e=>{e.preventDefault();analyze()}
$('upload').onclick=()=>$('file').click()
$('file').onchange=e=>{if(e.target.files.length)analyze(e.target.files[0]);e.target.value=''}
if(isLocal){
  const key=new URLSearchParams(location.hash.slice(1)).get('video')
  if(key&&/^[\w-]{11}$/.test(key)){$('url').value=watchURL(key);openImport(true)}
}

async function browserPiano(file){
  if(file.size>100*1024*1024)throw Error('Vui lòng chọn tệp dưới 100 MB.')
  say('Piano AI: đang giải mã bản thu','busy')
  const context=new OfflineAudioContext(1,1,16000)
  let input
  try{input=await context.decodeAudioData(await file.arrayBuffer())}
  catch{throw Error('Chrome không giải mã được tệp này. Thử WAV hoặc bỏ chọn Piano AI.')}
  if(input.duration>600||input.duration<.15)throw Error('Chọn bản thu dài tối đa 10 phút.')
  const audio=new Float32Array(input.length)
  for(let ch=0;ch<input.numberOfChannels;ch++){
    const channel=input.getChannelData(ch)
    for(let i=0;i<input.length;i++)audio[i]+=channel[i]/input.numberOfChannels
  }
  say('Piano AI: đang tải mô hình','busy')
  const worker=new Worker('/piano-worker.js')
  $('stopJob').hidden=false
  try{
    return await new Promise((resolve,reject)=>{
      $('stopJob').onclick=()=>reject(stop('Đã dừng phân tích.'))
      worker.onerror=()=>reject(Error('Không khởi động được Piano AI. Hãy thử chế độ nhanh.'))
      worker.onmessage=({data})=>{
        if(data.progress)say(data.progress,'busy')
        if(data.error)reject(Error(data.error))
        if(data.score)resolve(data.score)
      }
      worker.postMessage(audio,[audio.buffer])
    })
  }finally{
    worker.terminate()
    $('stopJob').hidden=true
    $('stopJob').onclick=null
  }
}

// Restore the last session once every handler above exists.
for(const id of ['level','speed'])if([...$(id).options].some(o=>o.value===String(prefs[id])))$(id).value=prefs[id]
rate=+$('speed').value
labels=prefs.labels??true
zoomed=prefs.zoom??false
$('volume').value=prefs.volume??.65
$('volume').oninput()
const wanted=prefs.song
choose(scores.has(wanted)?wanted:'twinkle')
// Bring back the last song once it has loaded, unless practice has already begun.
{
  const first=library.value,initialTime=t
  const resume=id=>{
    if(id===wanted&&id!==first&&library.value===first&&t===initialTime&&!playing&&!$('studio').open&&!library.disabled&&!$('editor').open)choose(id)
  }
  stored.then(rows=>{
    for(const [id,{name,song}] of rows){
      if(isImported(id)){
        register(id,name,song)
        if(song.video)imported.set(song.video,id)
        resume(id)
      }else if(scores.has(id)){
        scores.set(id,song)
        if(library.value===id&&!playing)prepare(true)
      }
    }
  })
  for(const key of Object.keys(catalog))openScore(key).then(resume).catch(()=>{})
}
