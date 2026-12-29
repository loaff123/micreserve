// All frequencies and separations are integer kHz.
function integer(x,lo,hi){
  return Number.isInteger(x)&&x>=lo&&x<=hi
}
export function validate(job){
  if(!job||Object.keys(job).sort().join()!=='freq,guard,spacing')throw Error('fields')
  const {freq,spacing,guard}=job
  if(!integer(spacing,1,10000))throw Error('spacing')
  if(!integer(guard,1,spacing))throw Error('guard')
  if(!Array.isArray(freq)||!integer(freq.length,2,22))throw Error('count')
  let last=0
  for(const f of freq){
    if(!integer(f,100000,999999))throw Error('frequency')
    if(f<=last)throw Error('order')
    last=f
  }
  return job
}
function check(job,active){
  validate(job)
  if(!Array.isArray(active)||new Set(active).size!==active.length)throw Error('active')
  for(const f of active)if(!job.freq.includes(f))throw Error('active')
}
// Enumerate spacing witnesses before IM3. The two sums represent a+b-c
// landing near d. Repeating a allows a two-transmitter product.
function* rules({spacing,guard},f){
  const n=f.length
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
    if(Math.abs(f[i]-f[j])<spacing)yield [f[i],f[j]]
  }
  for(let i=0;i<n;i++)for(let j=i;j<n;j++){
    for(let k=0;k<n;k++){
      if(k===i||k===j)continue
      for(let l=k+1;l<n;l++){
        if(l===i||l===j)continue
        if(i!==j&&i>k)continue // symmetric pair of sums
        if(Math.abs(f[i]+f[j]-f[k]-f[l])<guard)yield [f[i],f[j],f[k],f[l]]
      }
    }
  }
}
export function conflict(job,active){
  check(job,active)
  return rules(job,active).next().value??null
}
export function matrix(job,active){
  if(!active.length||conflict(job,active))throw Error('active')
  const idle=job.freq.filter(f=>!active.includes(f))
  return active.map(drop=>idle.map(add=>{
    const next=active.filter(f=>f!==drop).concat(add).sort((a,b)=>a-b)
    return rules(job,next).next().value??null
  }))
}
export function evaluate(job,active){
  const counts=matrix(job,active).map(row=>row.filter(c=>c===null).length)
  return {active,min:Math.min(...counts),total:counts.reduce((a,b)=>a+b,0)}
}
function count(v){
  v-=v>>>1&0x55555555
  v=(v&0x33333333)+(v>>>2&0x33333333)
  return ((v+(v>>>4)&0x0f0f0f0f)*0x01010101)>>>24
}
function lex(a,b){
  const d=a^b
  return !!(a&d&-d)
}
function search(job,first){
  const {freq}=validate(job),n=freq.length,size=1<<n
  // forbidden[S] contains each carrier completing a conflict in S. Mark
  // minimal triggers, then propagate to every superset by subset OR.
  const forbidden=new Uint32Array(size)
  for(const rule of rules(job,freq)){
    let edge=0
    for(const f of rule)edge|=1<<freq.indexOf(f)
    for(let r=edge;r;r&=r-1){
      const bit=r&-r
      forbidden[edge^bit]|=bit
    }
  }
  for(let step=1;step<size;step*=2){
    for(let start=0;start<size;start+=step*2){
      for(let i=start;i<start+step;i++)forbidden[i+step]|=forbidden[i]
    }
  }
  const unpack=mask=>freq.filter((_,i)=>mask&(1<<i))
  const byMin=Array(n)
  let chosen=0,largest=0
  for(let s=1;s<size;s++){
    if(forbidden[s]&s)continue
    const length=count(s)
    if(first){
      if(length>largest||length===largest&&lex(s,chosen)){chosen=s;largest=length}
      continue
    }
    let min=n,total=0
    for(let r=s;r;r&=r-1){
      const drop=r&-r
      const options=n-count(s|forbidden[s^drop])
      min=Math.min(min,options)
      total+=options
    }
    const old=byMin[min]
    if(!old||length>old.length||length===old.length&&
       (total>old.total||total===old.total&&lex(s,old.mask)))
      byMin[min]={mask:s,length,min,total}
  }
  if(first)return evaluate(job,unpack(chosen))
  // Descending scan keeps the larger minimum when sizes tie.
  let best
  const result=Array(n)
  for(let k=n-1;k>=0;k--){
    const row=byMin[k]
    if(row&&(!best||row.length>best.length))best=row
    result[k]={active:unpack(best.mask),min:best.min,total:best.total}
  }
  return result
}
export function solve(job){return search(job,false)}
export function primary(job){return search(job,true)}
