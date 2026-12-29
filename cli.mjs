import {readFileSync,statSync} from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import {analyse,report,csv,parseJSON,number} from './formats.mjs'
import example from './examples/stage.json' with {type:'json'}
function read(path){
  const file=statSync(path)
  if(!file.isFile()||file.size>1048576)throw Error('Invalid file or too large')
  return new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(path))
}
try{
  const [cmd,...args]=process.argv.slice(2)
  const n=args.length
  if(!(cmd==='demo'&&!n||cmd==='verify'&&n===2||['plan','csv'].includes(cmd)&&(n===1||n===2)))
    throw Error('demo | plan input.json [k or primary] | csv input.json [k or primary] | verify input.json report.json')
  const data=analyse(cmd==='demo'?example:parseJSON(read(args[0])))
  if(cmd==='verify'){
    const raw=read(args[1]),saved=JSON.parse(raw)
    if(raw.trim()!==JSON.stringify(saved)||!isDeepStrictEqual(saved,report(data,saved.target)))throw Error('Report mismatch')
    console.log('Verified')
  }else if(cmd==='demo'){
    console.log('target active minimum swaps frequencies_kHz')
    for(const target of ['primary',1,2]){
      const {plan:p}=report(data,target)
      console.log(target,p.active.length,p.min,p.total,p.active.join(','))
    }
  }else{
    const out=report(data,n===1?1:args[1]==='primary'?'primary':number(args[1],'target'))
    if(cmd==='plan')console.log(JSON.stringify(out))
    else process.stdout.write(csv(out))
  }
}catch(e){console.error(e instanceof SyntaxError?'Invalid JSON':e.code?'Cannot read file':e.message);process.exitCode=1}
