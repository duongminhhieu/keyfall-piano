const assert=require('node:assert/strict')
const piano=require('./arrangement')
const fixtures=['flower-dance','alice-piano','viva']
const pitches=(n,h)=>n.filter(v=>v[3]===h).map(v=>v[0]).sort((a,b)=>a-b)
function review(song,mode,split=0){
  const {notes,pedals}=piano.prepare(song,mode,split)
  let held=[],largest=0,maxKeys=0
  assert(notes.length>0)
  if(mode==='full')assert.equal(notes.length,song.notes.length)
  for(const n of notes){
    const [p,s,d,hand,v,ring]=n
    assert(d>0&&d<=ring&&Number.isFinite(ring))
    if(split)assert.equal(hand,p<split?0:1)
    held=held.filter(n=>n[1]+n[2]>s+1e-8)
    held.push(n)
    if(mode==='full')continue
    assert.equal(new Set(held.map(n=>n[0])).size,held.length)
    const left=pitches(held,0),right=pitches(held,1)
    if(left.length&&right.length)assert(left.at(-1)<right[0])
    for(const keys of [left,right])if(keys.length){
      largest=Math.max(largest,keys.at(-1)-keys[0])
      maxKeys=Math.max(maxKeys,keys.length)
      assert(largest<=(mode==='easy'?9:12))
      assert(maxKeys<=(mode==='easy'?2:4))
    }
  }
  for(let i=0;i<pedals.length;i++){
    const [a,b]=pedals[i]
    assert(a>=0&&b<=song.duration+.001&&a<b)
    if(i)assert(a>pedals[i-1][1])
  }
  if(!split)console.log(song.title.slice(0,12),mode,notes.length,pedals.length,largest,maxKeys)
  return notes
}
for(const file of fixtures){
  const song=require('./'+file+'.json')
  for(const mode of ['normal','easy','full'])review(song,mode)
  review(song,'normal',60)
}
const flower=require('./flower-dance.json')
const test=piano.prepare(flower)
const active=test.notes.filter(n=>n[1]<=62.9&&n[1]+n[2]>62.9)
assert.deepEqual(pitches(active,0),[51,54])
assert.deepEqual(pitches(active,1),[66])
assert(test.pedals.some(([a,b])=>a<62.9&&b>62.9))
const adversarial={duration:3,notes:[21,32,36,44,48,53,56,60,68,69,85,89,108].map(p=>[p,0,2])}
review({...adversarial,title:'large chord'},'normal')
