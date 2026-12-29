// Time in the notation model is integral ticks. Never quantize player events in place.
function musicXML(title,notes,pedals,{bpm,meter,offset,grid,fifths,markPedal},sample){
  const bar=meter*grid, ticks=s=>Math.round((s-offset)*bpm*grid/60)
  // Preserve pickups by adding a short first measure before the chosen downbeat.
  const lead=Math.max(0,-ticks(notes[0][1]))
  const pickup=lead%bar
  const hands=[[],[]],last=[new Map(),new Map()]
  let end=0,merged=0,drift=0
  for(const [p,s,d,h] of notes){
    const a=ticks(s)+lead
    if(sample&&a>=8*bar)break
    if(Math.abs((s-offset)*bpm*grid/60-ticks(s))>.35)drift++
    const b=a+Math.max(1,Math.round(d*bpm*grid/60))
    const prev=last[h].get(p)
    if(prev?.a===a){merged++;continue}
    if(prev)prev.b=Math.min(prev.b,a)
    const event={p,a,b}
    hands[h].push(event)
    last[h].set(p,event)
    end=Math.max(end,b)
  }
  function pitch(p){
    const pc=p%12
    const step=(fifths<0?'CDDEEFGGAABB':'CCDDEFFGGAAB')[pc]
    const alter='C D EF G A B'[pc]===' '?(fifths<0?-1:1):0
    return '<pitch><step>'+step+'</step><alter>'+alter+'</alter><octave>'+(Math.floor(p/12)-1)+'</octave></pitch>'
  }
  const names={1:'16th',2:'eighth',4:'quarter',8:'half',16:'whole'}
  const sizes=[16,12,8,6,4,3,2,1].filter(x=>x*grid%4===0)
  const safe=title.replace(/[\x00-\x1f<>]/g,' ').replaceAll('&','&amp;')
  let xml='<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>'+safe+'</work-title></work><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">'
  const limit=sample?Math.min(end,(pickup||bar)+7*bar):end
  const marks=[]
  if(markPedal)for(const [s,e] of pedals){
    const a=Math.max(0,ticks(s)+lead),b=Math.min(limit-1,ticks(e)+lead)
    if(a<b)marks.push([a,'start'],[b,'stop'])
  }
  let mi=0,count=0
  const pos=[0,0],active=[[],[]]
  for(let start=0;start<end&&(!sample||count<8);){
    const length=start===0&&pickup?pickup:bar,stop=start+length
    xml+='<measure number="'+(++count)+'"'+(length<bar?' implicit="yes"':'')+'>'
    if(!start)xml+='<attributes><divisions>'+grid+'</divisions><key><fifths>'+fifths+'</fifths></key><time><beats>'+meter+'</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>'+bpm+'</per-minute></metronome></direction-type><sound tempo="'+bpm+'"/></direction>'
    while(mi<marks.length&&marks[mi][0]<stop){
      const [at,kind]=marks[mi++]
      xml+='<direction placement="below"><direction-type><pedal type="'+kind+'" line="yes"/></direction-type><offset>'+Math.max(0,at-start)+'</offset><staff>2</staff></direction>'
    }
    for(const h of [1,0]){
      const staff=2-h,list=hands[h]
      if(!h)xml+='<backup><duration>'+length+'</duration></backup>'
      for(let at=start;at<stop;){
        active[h]=active[h].filter(n=>n.b>at)
        while(list[pos[h]]?.a===at)active[h].push(list[pos[h]++])
        const chord=active[h].sort((a,b)=>a.p-b.p)
        const next=Math.min(stop,list[pos[h]]?.a??stop,...chord.map(n=>n.b))
        const size=sizes.find(x=>x*grid/4<=next-at)
        const len=size*grid/4,dotted=!names[size]
        for(const [i,n] of (chord.length?chord:[null]).entries()){
          const ties=[]
          if(n&&n.a<at)ties.push('stop')
          if(n&&n.b>at+len&&(!sample||count<8||at+len<stop))ties.push('start')
          xml+='<note>'+(i?'<chord/>':'')+(n?pitch(n.p):'<rest/>')+'<duration>'+len+'</duration>'
          for(const tie of ties)xml+='<tie type="'+tie+'"/>'
          xml+='<voice>'+staff+'</voice><type>'+names[dotted?size*2/3:size]+'</type>'+(dotted?'<dot/>':'')+'<staff>'+staff+'</staff>'
          if(ties.length)xml+='<notations>'+ties.map(t=>'<tied type="'+t+'"/>').join('')+'</notations>'
          xml+='</note>'
        }
        at+=len
      }
    }
    xml+='</measure>'
    start=stop
  }
  const preview=hands.flat().filter(n=>n.a<Math.min(limit,(pickup||bar)+7*bar))
  return {preview,xml:xml+'</part></score-partwise>',count,merged,drift}
}
if(typeof module!=='undefined')module.exports=musicXML
