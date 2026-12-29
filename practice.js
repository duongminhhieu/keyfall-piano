// The score format is [MIDI pitch, onset in seconds, duration in seconds].
const library = $('library')
const scores = new Map()
function register(id, name, score) {
  scores.set(id, score)
  let star=false
  try{star=JSON.parse(localStorage.getItem('keyfall.progress.'+id))?.settings?.star}catch{}
  library.add(new Option((star?'★ ':'')+name, id))
}

// Imported songs and edited built-in songs stay in this browser.
const db=new Promise((ok,no)=>{
  const req=indexedDB.open('keyfall',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('songs',{keyPath:'id'})
  req.onsuccess=()=>ok(req.result)
  req.onerror=()=>no(req.error)
})
async function songs(mode,run){
  const tx=(await db).transaction('songs',mode)
  return new Promise((ok,no)=>{
    const req=run(tx.objectStore('songs'))
    // A request can succeed before a write transaction fails at commit.
    tx.oncomplete=()=>ok(req.result)
    tx.onabort=()=>no(tx.error)
  })
}
const isImported=id=>id.startsWith('session')
const stored=songs('readonly',s=>s.getAll()).catch(()=>[]).then(rows=>new Map(rows.map(r=>[r.id,r])))
// Resolves to false when the browser refuses storage, such as a full disk.
function keep(id,video=scores.get(id).video){
  const song=scores.get(id)
  if(video)song.video=video
  const name=[...library.options].find(o=>o.value===id).text
  return songs('readwrite',s=>isImported(id)||song.original?s.put({id,name,song}):s.delete(id)).then(()=>true,()=>false)
}

function arrange(title, melody, bass, bpm, beats=4) {
  const beat = 60 / bpm
  const events = []
  let time = 0
  for (const token of melody.split(' ')) {
    const [pitch, length=1] = token.split('/').map(Number)
    events.push([pitch, time*beat, length*beat*.9])
    time += length
  }
  bass.forEach((pitch,i) => events.push([pitch, i*beats*beat, beats*beat*.88]))
  return {title, notes:events.sort((a,b)=>a[1]-b[1]), duration:time*beat,
          info:'Easy arrangement · '+bpm+' BPM'}
}

register('bach','Prelude in C Major',{title:'Prelude in C Major',notes,duration,info:'J. S. Bach · Demo excerpt'})
register('twinkle','Twinkle, Twinkle, Little Star',arrange('Twinkle, Twinkle, Little Star',
  '60 60 67 67 69 69 67/2 65 65 64 64 62 62 60/2 67 67 65 65 64 64 62/2 67 67 65 65 64 64 62/2 60 60 67 67 69 69 67/2 65 65 64 64 62 62 60/2',
  [48,53,53,48,55,55,55,55,48,53,53,48],80))
register('joy','Ode to Joy',arrange('Ode to Joy',
  '64 64 65 67 67 65 64 62 60 60 62 64 64/1.5 62/0.5 62/2 64 64 65 67 67 65 64 62 60 60 62 64 62/1.5 60/0.5 60/2',
  [48,55,48,55,48,55,48,48],90))
register('bells','Jingle Bells',arrange('Jingle Bells',
  '64 64 64/2 64 64 64/2 64 67 60/1.5 62/0.5 64/4 65 65 65/1.5 65/0.5 65 64 64 64/0.5 64/0.5 64 62 62 64 62/2 67/2',
  [48,48,48,48,53,48,55,55],104))

const noteName=p=>names[p%12]+(Math.floor(p/12)-1)
let groups=[]
const songNow=()=>scores.get(library.value)
function prepare(keep=false) {
  const song=songNow()
  const result=Piano.prepare(song,$('level').value,+$('split').value)
  if(!result.notes.length && $('level').value!=='full'){
    $('level').value='full'
    say('Không rút gọn được bài này nên đang hiện đủ nốt.')
    return prepare(keep)
  }
  notes=result.notes
  pedals=result.pedals
  duration=song.duration
  $('title').textContent=song.title
  $('title').title=song.title
  $('remove').hidden=!isImported(library.value)
  const source=song.pedals?'Pedal AI':'Pedal gợi ý'
  const count=notes.length.toLocaleString('vi-VN')
  $('info').textContent=count+' nốt · '+fmt(duration)+' · '+source+
    ($('level').value==='full'?' · Có thể vượt tầm tay':'')
  $('info').title=song.notes.length+' nốt trước khi chia tay'
  load(keep)
}
function choose(id,checkpoint) {
  Studio.leave()
  library.value=id
  say()
  Studio.restore(id,checkpoint)
  remember('song',id)
}
library.onchange=()=>choose(library.value)
const catalog={
  '3wh2SbSEmh0':['flower','Flower Dance','flower-dance'],
  'Myx39SJ5uQs':['alice','Không buông × Tìm em','alice-piano'],
  'SDlGRhAXAYw':['viva','Viva La Vida','viva']
}
const loading=new Map()
function openScore(video){
  if(!loading.has(video)){
    const [id,name,file]=catalog[video]
    const promise=fetch('/'+file+'.json').then(r=>{
      if(!r.ok)throw Error('Không tải được bản nhạc.')
      return r.json()
    }).then(async song=>{
      register(id,name,(await stored).get(id)?.song??song)
      return id
    }).catch(e=>{loading.delete(video);throw e})
    loading.set(video,promise)
  }
  return loading.get(video)
}
for(let p=36;p<=84;p++)$('split').add(new Option(noteName(p),p))
for(const id of ['split','level'])$(id).onchange=()=>{
  if(id==='level')remember(id,$(id).value)
  say()
  prepare(true)
}
function refreshHands(){
  groups=[]
  for(const [p,time,d,hand] of notes){
    if(!enabled(hand))continue
    if(!groups.length||time-groups.at(-1).time>.04)groups.push({time,keys:new Map()})
    groups.at(-1).keys.set(p,hand)
  }
  preview=null
  reset()
  draw()
}
function step(direction){
  const atStart=!preview&&t===0
  setPlay(false)
  const choices=groups.filter(g=>B===null||(g.time>=A&&g.time<B))
  if(!choices.length)return
  const group=direction>0
    ? choices.find(g=>g.time>t+.001||atStart)||(B!==null?choices[0]:choices.at(-1))
    : choices.findLast(g=>g.time<t-.001)||(B!==null?choices.at(-1):choices[0])
  audio()
  seek(group.time)
  preview=group.keys
  for(const p of preview.keys())tone(p,.65)
  draw()
  $('spoken').textContent=[0,1].map(h=>[h?'Phải':'Trái',chordOf(preview,h)]).filter(x=>x[1]).map(x=>x.join(' ')).join('. ')
}
$('prevNote').onclick=()=>step(-1)
$('nextNote').onclick=()=>step(1)

$('pedal').onclick=()=>{
  pedalOn=!pedalOn
  $('pedal').ariaPressed=String(pedalOn)
  reset()
  draw()
}
function drawPedal(){
  const strip=$('sustain'),horizon=5.1
  let next=null,down=false,used=0
  if(pedalOn)for(const [a,b] of pedals){
    if(b<=t)continue
    if(next===null){
      down=a<=t
      next=down?b:a
    }
    if(a>t+horizon)break
    const bar=strip.children[used++]||strip.appendChild(document.createElement('i'))
    bar.className=a<=t?'now':''
    bar.style.left=100*Math.max(0,a-t)/horizon+'%'
    bar.style.right=100*Math.max(0,1-(b-t)/horizon)+'%'
  }
  while(strip.children.length>used)strip.lastChild.remove()
  $('pedal').classList.toggle('down',down)
  const text=!pedalOn?'Tắt':down?'↓ Đạp':'↑ Nhả'
  if($('pedalAction').textContent!==text)$('pedalAction').textContent=text
  const cue=next===null?(pedalOn?'Không đạp':'Đã tắt'):(down?'Nhả':'Đạp')+' sau '+((next-t)/rate).toFixed(1)+' s'
  if($('pedalNext').textContent!==cue)$('pedalNext').textContent=cue
}

// Edits are saved with the score in this browser. The source file remains untouched.
let editing=[],editAt=0
function renderEdits(focus){
  const list=$('editKeys')
  list.replaceChildren()
  $('editError').textContent=''
  editing.forEach((note,index)=>{
    const row=document.createElement('div')
    row.className='group'
    const select=document.createElement('select')
    select.name='note'+index
    select.ariaLabel='Nốt '+(index+1)
    for(let p=21;p<=108;p++)select.add(new Option(noteName(p),p,false,p===note[0]))
    function hear(){audio();tone(note[0],.5)}
    row.append(select)
    const buttons=[['Nghe',hear],['Xóa',()=>{editing.splice(index,1);renderEdits(Math.min(index,editing.length-1))}]].map(([label,action])=>{
      const button=document.createElement('button')
      button.type='button'
      button.textContent=label
      button.onclick=action
      row.append(button)
      return button
    })
    const name=()=>{for(const b of buttons)b.ariaLabel=b.textContent+' nốt '+noteName(note[0])}
    select.onchange=()=>{note[0]=+select.value;note[4]=1;$('editError').textContent='';name();hear()}
    name()
    list.append(row)
  })
  $('addPitch').disabled=editing.length>=12
  if(focus!==undefined)(list.children[focus]?.firstChild??$('addPitch')).focus()
}
$('edit').onclick=()=>{
  setPlay(false)
  const raw=songNow().notes
  editAt=raw.reduce((a,n)=>Math.abs(n[1]-t)<Math.abs(a-t)?n[1]:a,raw[0][1])
  editing=raw.filter(n=>Math.abs(n[1]-editAt)<=.04).map(n=>n.slice())
  $('editTime').textContent=fmt(editAt)+'.'+String(Math.floor(editAt*100)%100).padStart(2,'0')
  $('undoAll').disabled=!songNow().original
  renderEdits()
  $('editor').showModal()
}
$('addPitch').onclick=()=>{
  let p=60
  while(editing.some(n=>n[0]===p))p++
  editing.push([p,editAt,.35,66,1])
  renderEdits(editing.length-1)
}
$('cancelEdit').onclick=()=>$('editor').close()
// Swap in a set of notes and offer the way back.
function applyNotes(song,notes,original,text){
  const before=[song.notes,song.original],id=library.value,at=t
  song.notes=notes
  if(original)song.original=original
  else delete song.original
  prepare(true)
  seek(at)
  keep(id).then(ok=>{if(!ok)say('Trình duyệt không cho lưu. Thay đổi sẽ mất khi tải lại trang.','error')})
  if(text)say(text,'ok',{label:'Hoàn tác',run:()=>{
    if(library.value!==id)choose(id)
    applyNotes(song,...before)
  }})
}
$('changes').onsubmit=e=>{
  e.preventDefault()
  const song=songNow()
  const pitches=new Set(editing.map(n=>n[0]))
  if(pitches.size!==editing.length)return $('editError').textContent='Có hai dòng cùng một phím. Đổi hoặc xóa bớt một dòng.'
  const changed=song.notes.filter(n=>Math.abs(n[1]-editAt)>.04).concat(editing)
  if(!changed.length)return $('editError').textContent='Bài tập cần ít nhất một nốt.'
  $('editor').close()
  t=editAt
  applyNotes(song,changed.sort((a,b)=>a[1]-b[1]),song.original??song.notes,'Đã lưu nốt vừa sửa.')
}
$('undoAll').onclick=()=>{
  const song=songNow()
  $('editor').close()
  applyNotes(song,song.original,null,'Đã khôi phục bài gốc.')
}
$('remove').onclick=async()=>{
  const id=library.value
  if(!confirm('Xóa “'+songNow().title+'” khỏi thư viện?'))return
  try{
    await songs('readwrite',s=>s.delete(id))
  }catch{
    say('Không thể xóa bài khỏi bộ nhớ trình duyệt. Hãy thử lại.','error')
    return
  }
  for(const [video,key] of imported)if(key===id)imported.delete(video)
  Studio.forget(id)
  scores.delete(id)
  const option=[...library.options].find(o=>o.value===id)
  const current=library.value===id
  option?.remove()
  if(!current)return
  choose('twinkle')
  library.focus()
}
