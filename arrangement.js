// Raw event format: [pitch, attack, key length, velocity?, onset confidence?].
// Practice events: [pitch, attack, key length, hand (0=L), velocity, sounding length].
// A sustained string is not a finger still holding a key.
const Piano = (() => {
  const byPitch=(a,b)=>a[0]-b[0]
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
  const span=items=>items.length?items.at(-1)[0]-items[0][0]:0

  function cluster(raw, mode) {
    const groups=[], last=new Map()
    for (const note of raw) {
      const [p,s,d,v=68,confidence=1]=note
      if (mode!=='full') {
        if(confidence<.5 && s-(last.get(p)?.[1]??-1)<.22)continue
        if ((confidence<.51 && d<.095 && v<46) || (mode==='easy' && confidence<.46)) continue
        const prior=last.get(p)
        if(prior && s-prior[1]<(mode==='easy'?.145:.078)){
          prior[2]=Math.max(prior[2],s+d-prior[1])
          continue
        }
      }
      const tolerance=mode==='easy'?.065:.04
      if (!groups.length || s-groups.at(-1).s>tolerance || groups.at(-1).keys.some(n=>n[0]===p))
        groups.push({s,keys:[]})
      const item=[p,s,d,v,confidence]
      groups.at(-1).keys.push(item)
      last.set(p,item)
    }
    for(const g of groups)g.keys.sort(byPitch)
    // A monophonic source with a bright timbre can appear as repeated stacks
    // of partials. Octaves on their own are never a reason to remove notes.
    if(mode!=='full'){
      const stacks=groups.filter(({keys})=>keys.length>=3 && keys.slice(1).every(n=>
        [12,19,24,28,31,34,36].includes(n[0]-keys[0][0]) && n[4]<keys[0][4]))
      if(stacks.length>=3 && stacks.length>=.8*groups.length)
        for(const group of stacks)group.keys.length=1
    }
    return groups
  }

  // For each possible division of a chord, retain pitches in a reachable window.
  // Give extra weight to the outer voices. Never transpose a note to force a fit.
  function voicing(keys,hand,reach,limit) {
    if(!keys.length || (span(keys)<=reach && keys.length<=limit))return {keys,lost:0}
    const value=keys.map(([p,s,d,v,q],i)=>1.6+v/60+q+Math.min(.5,d)+
      ((hand?i===keys.length-1:i===0)?3:0))
    let best=[],score=-1
    for(let i=0;i<keys.length;i++){
      const ids=[]
      for(let j=i;j<keys.length && keys[j][0]-keys[i][0]<=reach;j++)ids.push(j)
      ids.sort((a,b)=>value[b]-value[a])
      ids.length=Math.min(limit,ids.length)
      const sum=ids.reduce((a,j)=>a+value[j],0)
      if(sum>score){best=ids.map(j=>keys[j]).sort(byPitch);score=sum}
    }
    return {keys:best,lost:value.reduce((a,b)=>a+b,0)-score}
  }

  function candidates(group,reach,limit,split) {
    const keys=group.keys, choices=[]
    const fixed=split?keys.filter(n=>n[0]<split).length:null
    for(let cut=0;cut<=keys.length;cut++){
      if(fixed!==null && cut!==fixed)continue
      const left=voicing(keys.slice(0,cut),0,reach,limit)
      const right=voicing(keys.slice(cut),1,reach,limit)
      const hands=[left.keys,right.keys]
      let cost=(left.lost+right.lost)*2.8
      for(let h=0;h<2;h++){
        const part=hands[h]
        if(!part.length)continue
        cost+=.09*Math.max(0,span(part)-7)**2 + .25*(part.length-1)**2
        for(const [p] of part)cost+=.11*Math.max(0,h?56-p:p-64)
      }
      if(left.keys.length&&right.keys.length){
        const gap=right.keys[0][0]-left.keys.at(-1)[0]
        cost+=Math.max(0,5-gap)*.46-.14*Math.min(10,gap)
      }
      choices.push({hands,cost})
    }
    return choices
  }

  // Beam search considers adjacent phrases rather than choosing a new C4 split
  // for every chord. Positions decay towards a neutral register after a rest.
  function assign(groups,reach,limit,split) {
    let states=[{cost:0,centers:[49,70],times:[-10,-10],bounds:[null,null]}]
    for(const group of groups) {
      const possible=candidates(group,reach,limit,split)
      const next=[]
      for(const c of possible) for(const prev of states){
        let cost=prev.cost+c.cost
        const centers=prev.centers.slice(),times=prev.times.slice(),bounds=prev.bounds.slice()
        for(let h=0;h<2;h++){
          const part=c.hands[h]
          if(!part.length)continue
          const dt=group.s-times[h], center=(part[0][0]+part.at(-1)[0])/2
          const travel=Math.abs(center-centers[h])
          // Keep a repeated accompaniment figure on the same side while
          // allowing a hand-off when the phrase or register changes.
          let history=prev
          for(let k=0;k<5 && history?.hands && group.s-history.s<.8;k++,history=history.prev){
            if(part.some(n=>history.hands[1-h].some(a=>a[0]===n[0]))){
              cost+=1.75
              break
            }
          }
          const prior=bounds[h]
          if(prior){
            const stretch=Math.max(part.at(-1)[0],prior[1])-Math.min(part[0][0],prior[0])
            cost+=Math.max(0,stretch-reach-25*Math.max(0,dt-.09))*.95
          }
          cost+=.029*Math.abs(center-(h?70:49))+.24*travel/(1+dt*2)
          if(dt<.8 && travel<2)cost-=.4
          times[h]=group.s
          centers[h]=center
          bounds[h]=[part[0][0],part.at(-1)[0]]
        }
        if(group.s-Math.min(...times)<1.2)cost+=Math.max(0,5+centers[0]-centers[1])*.65
        next.push({s:group.s,cost,centers,times,bounds,prev,hands:c.hands})
      }
      next.sort((a,b)=>a.cost-b.cost)
      const seen=new Set()
      states=[]
      for(const state of next){
        const key=state.centers.join('/')+'@'+state.times.join('/')
        if(seen.has(key))continue
        seen.add(key)
        states.push(state)
        if(states.length===10)break
      }
    }
    let state=states[0]
    for(let i=groups.length-1;i>=0;i--){groups[i].hands=state.hands;state=state.prev}
  }

  function suggestedPedal(groups,duration) {
    const intervals=[]
    let start=null,lastBass=null,end=0
    function close(at){
      if(start!==null&&at-start>.21)intervals.push([start,at])
      start=null
    }
    for(const g of groups){
      const bass=g.hands[0][0]?.[0]
      const gap=g.s-end>.28
      if(start!==null && (gap || g.s-start>1.7 ||
          (bass!=null && g.s-start>.54 && Math.abs(bass-lastBass)>=3))){
        close(Math.min(g.s-.035,end+.15,start+1.85))
      }
      if(start===null && (bass!=null||g.keys.length>=2)){
        start=g.s+.04
        lastBass=bass??g.keys[0][0]
      }
      end=Math.max(end,...g.keys.map(n=>n[1]+n[2]))
    }
    if(start!==null)close(Math.min(duration,end+.1,start+1.85))
    return intervals
  }

  function prepare(song,mode='normal',split=0) {
    const groups=cluster(song.notes,mode)
    const reach=mode==='easy'?9:mode==='full'?Infinity:12
    const limit=mode==='easy'?2:mode==='full'?Infinity:4
    assign(groups,reach,limit,split)
    let pedals=song.pedals??suggestedPedal(groups,song.duration)
    const notes=[],held=[],previous=[null,null]
    for(const g of groups){
      const attacks=[]
      for(let h=0;h<2;h++){
        let part=g.hands[h]
        if(!part.length)continue
        // Avoid instantaneous jumps between widely separated attacks.
        if(previous[h] && mode!=='full'){
          const [when,low,high]=previous[h]
          const dt=g.s-when
          const width=reach+Math.max(0,dt-.085)*(mode==='easy'?25:47)
          part=part.filter(n=>n[0]>=high-width && n[0]<=low+width)
          if(mode==='easy'&&dt<.115)part=[]
        }
        if(!part.length)continue
        previous[h]=[g.s,part[0][0],part.at(-1)[0]]
        for(const [p,s,d,v] of part){
          const start=mode==='full'?s:g.s
          attacks.push([p,start,Math.min(song.duration-start,d+s-start),h,v])
        }
      }
      if(!attacks.length)continue
      // Keep lower/upper hands ordered, including notes from previous attacks.
      // Shorten older holds when a hand has to move. Pedal tails are added later.
      for(let i=held.length-1;i>=0;i--)if(held[i][1]+held[i][2]<=g.s)held.splice(i,1)
      const occupied=attacks.slice()
      for(let i=held.length-1;i>=0;i--){
        const old=held[i], [p,s,d,h]=old
        const same=occupied.filter(n=>n[3]===h)
        const clash=occupied.some(n=>n[0]===p || (h!==n[3] && (h?p<n[0]:p>n[0])))
        const crowded=same.length>=limit || same.some(n=>Math.abs(n[0]-p)>reach)
        if(mode!=='full' && (clash||crowded)){
          old[2]=Math.max(.001,g.s-s-.018)
          held.splice(i,1)
        }else occupied.push(old)
      }
      held.push(...attacks)
      notes.push(...attacks)
    }
    notes.sort((a,b)=>a[1]-b[1]||a[0]-b[0])
    // A transcription may include the sound held by the damper pedal.
    // Free the fingers before the next figure while preserving that resonance.
    const nextHand=[Infinity,Infinity]
    let lastTime=Infinity
    const arriving=new Set()
    for(let i=notes.length-1;i>=0;i--){
      const n=notes[i], [p,s,d,h]=n
      if(s!==lastTime){
        for(const side of arriving)nextHand[side]=lastTime
        arriving.clear()
        lastTime=s
      }
      arriving.add(h)
      if(mode!=='full' && d>.16 && Number.isFinite(nextHand[h])){
        const ped=pedals.find(([a,b])=>a<s+d && b>s+.08)
        if(ped && ped[0]<=nextHand[h]+.08){
          const release=Math.max(s+.10, ped[0]+.028, nextHand[h]-.025)
          if(release<ped[1])n[2]=Math.min(d,release-s)
        }
      }
    }
    const next=new Map()
    for(let i=notes.length-1;i>=0;i--){
      const n=notes[i], [p,s,d]=n
      const k=pedals.findIndex(r=>r[1]>s+d)
      const stop=k>=0&&pedals[k][0]<=s+d?pedals[k][1]:s+d
      n[5]=Math.max(d, Math.min(song.duration,next.get(p)??Infinity,stop)-s)
      next.set(p,s)
    }
    return {notes,pedals}
  }
  return {prepare}
})()
if(typeof module!=='undefined')module.exports=Piano
