import {parseJSON,parse,analyse,report,csv,mhz} from './formats.mjs'
const $=id=>document.getElementById(id),put=(id,v)=>$(id).textContent=v
let zh=false,example,data,r,i=0,j=0
const t=(en,cn)=>zh?cn:en
function add(el,tag,txt='',cls=''){
  const child=document.createElement(tag)
  child.textContent=txt
  child.className=cls
  el.append(child)
  return child
}
function language(){
  document.documentElement.lang=t('en','zh-CN')
  for(const el of document.querySelectorAll('[data-t]'))el.textContent=t(...el.dataset.t.split('|'))
  document.title='MicReserve · '+document.querySelector('h1').textContent
  put('lang',t('简体中文','English'))
  if(r)render()
  else put('error',t('Example unavailable. Enter frequencies.','样例不可用，请输入频率。'))
}
function load(job){
  data=analyse(job)
  $('work').hidden=false
  put('error','')
  $('goal').replaceChildren(...data.plans.map((_,k)=>new Option(k,k)))
  $('goal').value='1'
  select(1)
}
function select(target){
  r=report(data,target)
  i=r.cells.findIndex(row=>row.filter(c=>!c).length===r.plan.min)
  j=Math.max(0,r.cells[i].indexOf(null))
  render()
}
function render(){
  const {job,plan:p,idle,target,primary,cells}=r
  const n=job.freq.length,compare=target==='primary'
  put('label',job===example?t('Stage 01 · Synthetic example','舞台 01 · 合成样例'):t('Custom list','自定义列表'))
  put('count',p.active.length);put('min',p.min);put('total',p.total);put('n',n)
  $('min').classList.toggle('risk',!p.min)
  $('compare').setAttribute('aria-pressed',compare)
  put('compare',compare?t('Back to plan','回到方案'):t('Primary first','主频优先'))
  $('goal').disabled=compare
  put('profile',t('Spacing ','间距 ')+job.spacing+t(' · IM guard ',' · 互调保护间隔 ')+job.guard+' kHz')
  const desc=x=>x.active.length+t(' active, minimum ',' 路，最少备选 ')+x.min
  const k=Number($('goal').value)
  put('summary',(compare?t('Showing primary first. ','当前为主频优先。'):t('Showing reserve plan. ','当前为备选方案。'))+
    t('Target ','目标 ')+k+' → '+desc(data.plans[k])+t('   /   Primary first → ','   /   主频优先 → ')+desc(primary))
  $('head').replaceChildren()
  const head=add($('head'),'tr')
  add(head,'th',t('Off ↓  MHz','停用 ↓ MHz'))
  idle.forEach(f=>add(head,'th',mhz(f)).scope='col')
  $('body').replaceChildren()
  cells.forEach((row,a)=>{
    const tr=add($('body'),'tr'),label=add(tr,'th',mhz(p.active[a]))
    label.scope='row'
    add(label,'b',row.filter(v=>!v).length).title=t('Valid swaps ','可替换数 ')+row.filter(v=>!v).length
    row.forEach((w,b)=>{
      const kind=!w?'✓':w.length===2?'S':w[0]===w[1]?'2':'3'
      const btn=add(add(tr,'td'),'button',kind,!w?'valid':'')
      btn.id='cell-'+a+'-'+b
      btn.ariaLabel=mhz(p.active[a])+' → '+mhz(idle[b])+' MHz · '+(!w?t('Available','可用'):kind==='S'?t('Spacing','间距'):'IM3 × '+kind)
      btn.onclick=()=>pick(a,b)
      btn.onkeydown=e=>{
        const move={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[e.key]
        if(!move)return
        e.preventDefault()
        if($('cell-'+(a+move[0])+'-'+(b+move[1])))pick(a+move[0],b+move[1],true)
      }
    })
  })
  $('nav').hidden=!idle.length
  $('csv').disabled=!idle.length
  pick(i,j)
}
function pick(a,b,focus=false){
  i=a;j=b
  const {plan:p,idle,job,cells}=r
  const d=$('detail'),from=p.active[i],to=idle[j]
  d.replaceChildren()
  const graph=$('spectrum'),freq=job.freq
  graph.replaceChildren()
  const lo=freq[0],hi=freq.at(-1)
  graph.ariaLabel=t('Candidate positions, MHz','候选位置，MHz')+' '+mhz(lo)+' – '+mhz(hi)
  for(const f of freq){
    const cls=idle.length&&f===from?'off':f===to?'trial':p.active.includes(f)?'active':''
    const mark=add(graph,'i','',cls)
    mark.style.left=100*(f-lo)/(hi-lo)+'%'
    mark.title=mhz(f)+' MHz'
  }
  add(graph,'small',mhz(lo)).style.left=0
  add(graph,'small','MHz').style.left='45%'
  add(graph,'small',mhz(hi)).style.right=0
  if(!idle.length){
    add(d,'p',r.target==='primary'?t('All frequencies in use. Return to the reserve plan to adjust the target.','所有频率均在使用。请回到方案调整备选目标。'):t('All frequencies in use. Raise the target to reserve an alternative.','所有频率均在使用。提高目标以预留替补。'))
    return
  }
  const w=cells[i][j]
  add(d,'b',w?t('Blocked','不可用'):t('Available','可用'),w?'blocked':'ok')
  add(d,'strong',mhz(from)+' → '+mhz(to))
  add(d,'p',t('Off → trial · MHz','停用 → 试换 · MHz'))
  if(!w){
    add(d,'p',t('Both carrier spacing and third-order checks pass after this swap.','替换后的载频间距和三阶互调检查均通过。'))
    add(d,'code',p.active.map(v=>v===from?to:v).sort((x,y)=>x-y).map(mhz).join('  ')+' MHz')
  }else if(w.length===2){
    add(d,'p',t('Two carriers would be too close.','两个载频距离过近。'))
    add(d,'code',w.map(mhz).join(' ↔ ')+' MHz · '+Math.abs(w[0]-w[1])+' < '+job.spacing+' kHz')
  }else{
    const [u,v,c,h]=w,product=u+v-c
    add(d,'p',t('A third-order product falls inside the guard around ','三阶互调产物落入以下载频的保护区间 ')+mhz(h)+' MHz.')
    add(d,'code',mhz(u)+' + '+mhz(v)+' − '+mhz(c)+' = '+mhz(product)+' MHz · '+Math.abs(product-h)+' < '+job.guard+' kHz')
  }
  for(const [y,row] of [...$('body').rows].entries()){
    row.cells[0].classList.toggle('current',i===y)
    cells[y].forEach((_,x)=>{
      const btn=$('cell-'+y+'-'+x),on=y===i&&x===j
      btn.tabIndex=on?0:-1
      btn.setAttribute('aria-pressed',on)
      if(!y)$('head').rows[0].cells[x+1].classList.toggle('current',x===j)
    })
  }
  const btn=$('cell-'+i+'-'+j)
  if(focus)btn.focus({preventScroll:true})
  const scroll=$('scroll'),box=scroll.getBoundingClientRect(),pos=btn.getBoundingClientRect()
  const left=box.left+$('head').rows[0].cells[0].offsetWidth+6
  if(pos.left<left)scroll.scrollLeft+=pos.left-left
  else if(pos.right>box.right-4)scroll.scrollLeft+=pos.right-box.right+4
  if(focus)btn.scrollIntoView({block:'nearest',inline:'nearest'})
}
function move(delta){
  const n=r.idle.length,size=n*r.cells.length
  const index=(i*n+j+size+delta)%size
  pick(Math.floor(index/n),index%n)
}
$('prev').onclick=()=>move(-1)
$('next').onclick=()=>move(1)
$('goal').onchange=()=>select(Number($('goal').value))
$('compare').onclick=()=>select(r.target==='primary'?Number($('goal').value):'primary')
$('lang').onclick=()=>{zh=!zh;language()}
$('help').onclick=()=>$('guide').showModal()
$('close').onclick=()=>$('guide').close()
$('reset').onclick=()=>load(example)
$('edit').onclick=()=>{
  const z=data?.job
  $('data').value=z?z.freq.map(mhz).join(', '):''
  $('spacing').value=z?.spacing??''
  $('guard').value=z?.guard??''
  put('invalid','');$('editor').showModal()
}
$('cancel').onclick=()=>$('editor').close()
$('editor').onclose=()=>{if(!$('editor').open)$('form').reset()}
$('form').onsubmit=e=>{
  e.preventDefault()
  try{
    load(parse($('data').value,$('spacing').value,$('guard').value))
    $('editor').close()
  }catch(err){
    const messages={frequency:['Check MHz values.','请检查频率（MHz）。'],count:['Enter 2–22 frequencies.','请输入 2 至 22 个频率。'],order:['Duplicate frequency.','频率重复。'],spacing:['Check spacing.','请检查间距。'],guard:['Check guard.','请检查保护间隔。']}
    put('invalid',t(...(messages[err.message]??['Cannot compute this list.','无法计算。'])))
  }
}
for(const id of ['csv','job','report'])$(id).onclick=()=>{
  const ext=id==='csv'?'csv':'json',a=document.createElement('a')
  const body=id==='csv'?csv(r):JSON.stringify(id==='job'?r.job:r)+'\n'
  a.href=URL.createObjectURL(new Blob([body],{type:ext==='csv'?'text/csv':'application/json'}))
  a.download='micreserve-'+id+'-'+r.target+'.'+ext
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
try{
  const res=await fetch('./examples/stage.json')
  if(!res.ok)throw Error('sample')
  example=parseJSON(await res.text())
  load(example)
  $('reset').disabled=false
}catch{example=null}
$('edit').disabled=false
language()
