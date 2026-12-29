import {validate,solve,primary,matrix,evaluate} from './core.mjs'
export function parseJSON(text){
  if(text.length>1048576)throw Error('size')
  const data=JSON.parse(text)
  const compact=text.replace(/"(?:\\.|[^"\\])*"|[ \r\n\t]+/g,s=>s[0]==='"'?JSON.stringify(JSON.parse(s)):'')
  if(compact!==JSON.stringify(data))throw Error('JSON')
  return validate(data)
}
export function number(s,key){
  if(typeof s!=='string'||!/^\d{1,5}$/.test(s))throw Error(key)
  return Number(s)
}
export function parse(raw,space,im){
  const freq=raw.trim().split(/[\s,;]+/).map(s=>{
    if(!/^\d{3}(\.\d{1,3})?$/.test(s))throw Error('frequency')
    const [f,r='']=s.split('.')
    return Number(f+r.padEnd(3,'0'))
  }).sort((a,b)=>a-b)
  return validate({freq,spacing:number(space,'spacing'),guard:number(im,'guard')})
}
export const mhz=f=>(f/1000).toFixed(3)
export function analyse(job){
  return {job,plans:solve(job),primary:primary(job)}
}
export function report(data,target=1){
  const {job,plans,primary}=data
  if(target!=='primary'&&(!Number.isInteger(target)||target<0||target>=plans.length))throw Error('target')
  const plan=target==='primary'?primary:plans[target]
  const {active,min,total}=plan
  const check=evaluate(job,active)
  if(check.min!==min||check.total!==total)throw Error('score')
  const idle=job.freq.filter(f=>!active.includes(f))
  return {job,plans,primary,target,plan,idle,cells:matrix(job,active)}
}
export function csv({job,plan,idle,cells}){
  const rows=['off_kHz,trial_kHz,status,a_kHz,b_kHz,c_kHz,d_kHz,residual_kHz,spacing_kHz,guard_kHz']
  cells.forEach((row,i)=>row.forEach((w,j)=>{
    const [a,b,c='',d='']=w??['','']
    const type=!w?'available':c===''?'spacing':a===b?'IM3-two':'IM3-three'
    const residual=!w?'':c===''?Math.abs(a-b):Math.abs(a+b-c-d)
    rows.push([plan.active[i],idle[j],type,a,b,c,d,residual,job.spacing,job.guard].join(','))
  }))
  return rows.join('\r\n')+'\r\n'
}
