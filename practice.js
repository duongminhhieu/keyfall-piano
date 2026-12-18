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

function choose(id) {
  const song = scores.get(id)
  library.value=id
  notes=song.notes
  duration=song.duration
  $('title').textContent=song.title
  $('info').textContent=song.info || notes.length.toLocaleString('en-US')+' estimated notes · '+fmt(duration)
  $('status').textContent=''
  load()
}
library.onchange=()=>{choose(library.value);library.blur()}
fetch('/flower-dance.json').then(r=>r.json()).then(song=>{
  register('flower','Flower Dance',song)
  if(!playing && t===0 && library.value==='bach' && !$('analyze').disabled) choose('flower')
}).catch(()=>{$('status').textContent='Flower Dance could not load. Refresh to try again.'})

for(let p=36;p<=84;p++) {
  const name=names[p%12]+(Math.floor(p/12)-1)
  $('split').add(new Option(name,p,p===60,p===60))
}
$('split').onchange=()=>{
  $('split').blur()
  $('low').ariaPressed=$('high').ariaPressed='true'
  refreshHands()
}

let groups=[]
function refreshHands(){
  groups=[]
  for(const [p,time,d] of notes){
    if(!enabled(p)) continue
    // Group slightly staggered attacks from the transcription.
    if(!groups.length || time-groups.at(-1).time>.055) groups.push({time,keys:new Set()})
    groups.at(-1).keys.add(p)
  }
  preview=null
  reset()
  draw()
}
function step(direction){
  const atStart = !preview && t===0
  setPlay(false)
  const allowed=g=>A===null || B===null || (g.time>=A && g.time<B)
  const choices=groups.filter(allowed)
  if(!choices.length)return
  const group=direction>0
    ? choices.find(g=>g.time>t+.001 || atStart) || (B!==null?choices[0]:choices.at(-1))
    : choices.findLast(g=>g.time<t-.001) || (B!==null?choices.at(-1):choices[0])
  audio()
  seek(group.time)
  preview=group.keys
  for(const p of preview)tone(p,.65)
  draw()
}
$('prevNote').onclick=()=>step(-1)
$('nextNote').onclick=()=>step(1)
