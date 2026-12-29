import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {solve,primary,validate,conflict,evaluate,matrix} from './core.mjs'
import {parse,parseJSON,analyse,report,csv} from './formats.mjs'
import stage from './examples/stage.json' with {type:'json'}
const make=(values,spacing=100,guard=40)=>({freq:values.map(v=>v+500000),spacing,guard})
const block=job=>conflict(job,job.freq)
test('One primary change recovers every row',()=>{
  const base=primary(stage),p=solve(stage)[1]
  assert.deepEqual([base.min,base.total,base.active.length],[0,7,7])
  assert.deepEqual([p.min,p.total,p.active.length],[1,12,7])
  assert.deepEqual(p.active.filter(f=>!base.active.includes(f)),[553325])
  assert.deepEqual(base.active.filter(f=>!p.active.includes(f)),[552975])
  assert.deepEqual(solve(stage)[2],{active:[550425,551550,553325,553850,556025,556450],min:5,total:37})
})
test('Spacing includes equality',()=>{
  assert.equal(block(make([0,100])),null)
  assert.equal(block(make([0,99])).length,2)
})
test('Repeated source lands within 39 kHz, equality 40 passes',()=>{
  assert.deepEqual(block(make([0,300,639])),[500300,500300,500000,500639])
  assert.equal(block(make([0,300,640])),null)
})
test('Three different sources need the four-way constraint',()=>{
  const job=make([0,300,800,1139])
  assert.equal(block(job).length,4)
  for(const f of job.freq)assert.equal(conflict(job,job.freq.filter(v=>v!==f)),null)
  assert.equal(block(make([0,300,800,1140])),null)
})
test('A shared spare works only after a carrier drops',()=>{
  const job=make([0,500,1000])
  const p=solve(job)[1]
  assert.deepEqual(p,{active:[500000,500500],min:1,total:2})
  assert.deepEqual(matrix(job,p.active),[[null],[null]])
  assert.ok(block(job))
})
test('All valid, all incompatible, and highest target',()=>{
  const job=make([0,100,400])
  assert.deepEqual(solve(job).map(p=>p.active.length),[3,2,1])
  assert.equal(csv(report(analyse(job),0)).trim().split('\n').length,1)
  for(const p of solve(make([0,1,2])))assert.deepEqual(p,{active:[500000],min:2,total:2})
})
test('Exact masks respect translation, including high frequencies',()=>{
  const delta=430000
  const shift={...stage,freq:stage.freq.map(v=>v+delta)}
  assert.deepEqual(solve(shift),solve(stage).map(p=>({...p,active:p.active.map(v=>v+delta)})))
})
test('Dropping k from maximum gives a capacity lower bound',()=>{
  const results=solve(stage)
  for(const [k,p] of results.entries()){
    assert.ok(p.min>=k&&p.active.length>=Math.max(1,results[0].active.length-k))
    assert.deepEqual(evaluate(stage,p.active),p)
    if(k)assert.ok(results[k-1].active.length>=p.active.length)
  }
})
test('Reject bad candidate sets, spacing and guards',()=>{
  for(const bad of [{freq:[]},{freq:[100000]},{freq:Array.from({length:23},(_,i)=>100000+i)},
    {freq:[100001,100000]},{freq:[100000,100000]},{freq:[99999,100000]},{freq:[100000,1000000]},
    {freq:[100000,100001.5]},{spacing:0},{guard:351},{guard:0},{spacing:10001},{guard:'1'},{extra:1}])
    assert.throws(()=>validate({...stage,...bad}))
  for(const active of [[],[1],[550025,550025],[550025,550150]])assert.throws(()=>matrix(stage,active))
  for(const k of [-1,16,1.2,'1',null])assert.throws(()=>report(analyse(stage),k))
})
test('MHz paste normalises order and preserves kHz',()=>{
  assert.deepEqual(parse('550.001, 549.1\n550','350','100').freq,[549100,550000,550001])
  for(const f of ['550.0009,551','550,550.000','5e2,600','550,-551'])assert.throws(()=>parse(f,'350','100'))
  const raw=JSON.stringify(stage)
  assert.deepEqual(parseJSON(raw),stage)
  for(const alt of ['1e2','100.0','0,"guard":100'])assert.throws(()=>parseJSON(raw.replace('"guard":100','"guard":'+alt)))
})
test('CSV replays actual cells and residuals',()=>{
  const r=report(analyse(stage))
  const lines=csv(r).trim().split('\r\n').slice(1)
  assert.equal(lines.length,63)
  let total=0
  for(const line of lines){
    const [off,trial,status,a,b,c,d,residual]=line.split(',')
    const w=conflict(stage,r.plan.active.filter(v=>v!==+off).concat(+trial).sort((a,b)=>a-b))
    if(!w){assert.equal(status,'available');total++;continue}
    assert.deepEqual(w,[a,b,c,d].filter(Boolean).map(Number))
    assert.equal(+residual,w.length===2?Math.abs(a-b):Math.abs(+a+ +b-c-d))
  }
  assert.equal(total,12)
})
test('CLI refuses an invented working swap',()=>{
  function verify(file){
    return spawnSync(process.execPath,['cli.mjs','verify','examples/stage.json','evidence/'+file+'.json'],{encoding:'utf8'})
  }
  assert.equal(verify('plan').status,0)
  const bad=verify('damaged')
  assert.equal(bad.status,1)
  assert.match(bad.stderr,/Report mismatch/)
})
// A second independent formulation for medium instances. Two different
// positive pair differences must not be closer than guard. Shared endpoints
// with opposite signs correspond to a repeated source in the IM3 product.
test('Difference-set search agrees for 100 larger frequency pools',()=>{
  let seed=87299332
  function draw(n){seed=seed*16807%2147483647;return seed%n}
  for(let z=0;z<100;z++){
    const n=10+z%6
    const spacing=25*(2+draw(14)),guard=25*(1+draw(spacing/25))
    const freq=[500000]
    while(freq.length<n)freq.push(freq.at(-1)+25*(1+draw(32)))
    const job={freq,spacing,guard}
    const valid=new Set()
    function visit(start,s,diffs){
      if(s)valid.add(s)
      outer:for(let j=start;j<n;j++){
        const next=diffs.slice()
        for(let i=0;i<j;i++)if(s&(1<<i)){
          const gap=freq[j]-freq[i]
          if(gap<spacing||next.some(v=>Math.abs(v-gap)<guard))continue outer
          next.push(gap)
        }
        visit(j+1,s|(1<<j),next)
      }
    }
    visit(0,0,[])
    // The increasing DFS visits sets of each size in lexicographic order.
    const expected=Array(n)
    let baseline=[]
    for(const s of valid){
      const active=[],counts=[]
      for(let i=0;i<n;i++)if(s&(1<<i)){
        active.push(freq[i])
        let c=0
        for(let j=0;j<n;j++)if(!(s&(1<<j))&&valid.has(s^(1<<i)^(1<<j)))c++
        counts.push(c)
      }
      if(active.length>baseline.length)baseline=active
      const min=Math.min(...counts),total=counts.reduce((a,b)=>a+b,0)
      for(let k=0;k<=min;k++){
        const prev=expected[k]
        if(!prev||active.length>prev.active.length||
          active.length===prev.active.length&&(min>prev.min||min===prev.min&&total>prev.total))
          expected[k]={active,min,total}
      }
    }
    assert.deepEqual(solve(job),expected)
    assert.deepEqual(primary(job).active,baseline)
  }
})
