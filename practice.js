// The score format is [MIDI pitch, onset in seconds, duration in seconds].
const library = $('library')
const scores = new Map()
function register(id, name, score) {
  scores.set(id, score)
  library.add(new Option(name, id))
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
    return prepare(keep)
  }
  notes=result.notes
  pedals=result.pedals
  duration=song.duration
  $('title').textContent=song.title
  $('title').title=song.title
  const source=song.pedals?'Pedal AI':'Pedal gợi ý'
  const count=notes.length.toLocaleString('vi-VN')
  $('info').textContent=count+' nốt · '+fmt(duration)+' · '+source+
    ($('level').value==='full'?' · Có thể vượt tầm tay':'')
  $('info').title=song.notes.length+' nốt trước khi chia tay'
  load(keep)
}
function choose(id) {
  library.value=id
  $('status').textContent=''
  prepare()
}
library.onchange=()=>{choose(library.value);library.blur()}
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
    }).then(song=>{
      register(id,name,song)
      return id
    }).catch(e=>{loading.delete(video);throw e})
    loading.set(video,promise)
  }
  return loading.get(video)
}
for(const key of Object.keys(catalog)){
  openScore(key).then(id=>{
    if(id==='flower'&&!playing&&t===0&&library.value==='bach'&&!library.disabled&&!$('editor').open)choose(id)
  }).catch(()=>{})
}
for(let p=36;p<=84;p++)$('split').add(new Option(noteName(p),p))
for(const id of ['split','level'])$(id).onchange=()=>{
  $(id).blur()
  $('low').ariaPressed=$('high').ariaPressed='true'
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

// Edits belong to the score in this tab. The source file remains untouched.
let editing=[],editAt=0
function renderEdits(){
  const list=$('editKeys')
  list.replaceChildren()
  editing.forEach((note,index)=>{
    const row=document.createElement('div')
    row.className='group'
    const select=document.createElement('select')
    select.ariaLabel='Nốt '+(index+1)
    for(let p=21;p<=108;p++)select.add(new Option(noteName(p),p,false,p===note[0]))
    function hear(){audio();tone(note[0],.5)}
    select.onchange=()=>{note[0]=+select.value;note[4]=1;hear()}
    row.append(select)
    for(const [label,action] of [['Nghe',hear],['Xóa',()=>{editing.splice(index,1);renderEdits()}]]){
      const button=document.createElement('button')
      button.type='button'
      button.textContent=label
      button.onclick=action
      row.append(button)
    }
    list.append(row)
  })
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
  if(editing.length<12)editing.push([60,editAt,.35,66,1])
  renderEdits()
}
$('cancelEdit').onclick=()=>$('editor').close()
$('changes').onsubmit=e=>{
  e.preventDefault()
  const song=songNow()
  const pitches=new Set(editing.map(n=>n[0]))
  if(pitches.size!==editing.length)return alert('Mỗi phím chỉ được chọn một lần.')
  const changed=song.notes.filter(n=>Math.abs(n[1]-editAt)>.04).concat(editing)
  if(!changed.length)return alert('Bài tập cần ít nhất một nốt.')
  song.original??=song.notes
  song.notes=changed.sort((a,b)=>a[1]-b[1])
  $('editor').close()
  prepare(true)
  seek(editAt)
}
$('undoAll').onclick=()=>{
  const song=songNow()
  song.notes=song.original
  delete song.original
  $('editor').close()
  prepare(true)
}
