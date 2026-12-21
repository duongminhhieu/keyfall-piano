// Optional device-side transcription. Keep inference off the visualizer thread.
const base='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/'
const url='https://huggingface.co/stelee/piano-transcription-onnx/resolve/24c14424609da2cc2c4b16d051365904327dd242/piano_crnn.onnx'
async function verified(url,digest,cache=false){
  let store
  if(cache)try{store=await caches.open('keyfall-piano-v1')}catch{}
  const cached=await store?.match(url)
  const res=cached||await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'})
  if(!res.ok)throw Error('Download failed')
  let bytes
  if(cache&&!cached&&res.body){
    const reader=res.body.getReader()
    const blocks=[]
    let size=0,shown=-1
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      size+=value.length
      if(size>160*1024*1024)throw Error('Unexpected model size')
      blocks.push(value)
      const mb=Math.floor(size/1048576)
      if(mb!==shown){
        shown=mb
        postMessage({progress:'Piano AI · Đã tải '+mb+' / 147 MB · Đang chuẩn bị mô hình…'})
      }
    }
    bytes=await new Blob(blocks).arrayBuffer()
  }else bytes=await res.arrayBuffer()
  const sum=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  if(Array.from(sum,b=>b.toString(16).padStart(2,'0')).join('')!==digest){
    await store?.delete(url)
    throw Error('Integrity check failed')
  }
  if(store&&!cached)try{await store.put(url,new Response(bytes))}catch{}
  return bytes
}

function peak(v,i,limit,radius,threshold){
  if(v[i]<=threshold)return false
  for(let j=Math.max(i-radius,0);j<=Math.min(limit-1,i+radius);j++){
    if(v[j]>v[i]||(j<i&&v[j]===v[i]))return false
  }
  return true
}

// Keep only the center 8 s of each overlapping 10 s window (100 Hz).
async function transcribe(audio,session){
  const duration=audio.length/16000, frames=Math.ceil(duration*100)
  const results={}
  const tracks=['reg_onset','reg_offset','frame','velocity','pedal_onset','pedal_offset','pedal_frame']
  for(const key of tracks)results[key]=new Float32Array(frames*(key.startsWith('pedal')?1:88))
  for(let i=0;i<audio.length;i+=128000){
    const input=new Float32Array(160000)
    input.set(audio.subarray(Math.max(0,i-16000),i+144000),i?0:16000)
    const start=i/160, count=Math.min(frames-start,800)
    postMessage({progress:'Piano AI · Đoạn '+(i/128000+1)+' / '+Math.ceil(duration/8)+' · Đang nhận diện nốt và pedal'})
    const out=await session.run({audio:new ort.Tensor('float32',input,[1,160000])})
    for(const key of tracks){
      const n=key.startsWith('pedal')?1:88
      results[key].set(out[key].data.subarray(100*n,(100+count)*n),start*n)
      out[key].dispose()
    }
  }
  const notes=[],pedals=[]
  for(let k=0;k<88;k++){
    const on=new Float32Array(frames),off=new Float32Array(frames)
    for(let i=0;i<frames;i++){
      on[i]=results.reg_onset[i*88+k]
      off[i]=results.reg_offset[i*88+k]
    }
    const starts=[]
    for(let i=0;i<frames;i++)if(peak(on,i,frames,3,.34))starts.push(i)
    for(let j=0;j<starts.length;j++){
      const a=starts[j],limit=Math.min(a+800,starts[j+1]??frames)
      let max=0
      for(let i=a;i<Math.min(a+8,limit);i++)max=Math.max(max,results.frame[i*88+k])
      if(limit-a<4||max<.26)continue
      let end=a+3
      while(end<limit&&results.frame[end*88+k]>=.25)end++
      for(let i=a+4;i<=Math.min(limit,end+7,frames-1);i++)if(peak(off,i,frames,3,.32)){
        if(i>=end-10||off[i]>.56)end=i
        break
      }
      const length=Math.min(duration-a/100,(end-a)/100)
      if(length>=.04)notes.push([k+21,a/100,length,Math.max(12,Math.min(127,Math.trunc(results.velocity[a*88+k]*128))),on[a]])
    }
  }
  let down=-1
  for(let i=0;i<frames;i++){
    const p=results.pedal_frame[i]
    if(down>=0&&(p<.31||peak(results.pedal_offset,i,frames,4,.57))){
      if(i-down>=13)pedals.push([down/100,i/100])
      down=-1
    }else if(down<0&&p>=.59&&(!pedals.length||i/100>=pedals.at(-1)[1]+.065)){
      let best=i
      for(let j=Math.max(i-4,0);j<i;j++)if(results.pedal_onset[j]>results.pedal_onset[best])best=j
      down=results.pedal_onset[best]>.45&&(!pedals.length||best/100>=pedals.at(-1)[1]+.065)?best:i
    }
  }
  if(down>=0&&duration-down/100>=.13)pedals.push([down/100,duration])
  return {notes:notes.sort((a,b)=>a[1]-b[1]||a[0]-b[0]),duration,pedals,engine:'piano-v1'}
}

self.onmessage=async({data})=>{
  try{
    const js=await verified(base+'ort.wasm.min.js','65e09376df69107e881b5c34d2d37aed333a366b6d941073ec518168e269b87d')
    const script=URL.createObjectURL(new Blob([js],{type:'text/javascript'}))
    importScripts(script)
    URL.revokeObjectURL(script)
    ort.env.wasm.numThreads=1
    ort.env.wasm.wasmPaths=base
    const model=await verified(url,'743cf9fc88d1c24e5d4cc7a47ba55abd5c52c8623274355d79a981955fbbea99',true)
    const session=await ort.InferenceSession.create(model,{executionProviders:['wasm'],graphOptimizationLevel:'disabled'})
    const score=await transcribe(data,session)
    if(!score.notes.length)postMessage({error:'Không nhận diện được nốt piano trong bản thu.'})
    else postMessage({score})
  }catch(e){
    console.warn('Piano AI',e.message)
    postMessage({error:'Không chạy được Piano AI trên thiết bị này. Bỏ chọn Piano AI để dùng chế độ nhanh.'})
  }
}
