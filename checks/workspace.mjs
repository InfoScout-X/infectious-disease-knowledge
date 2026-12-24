import assert from 'node:assert/strict'
import {readFileSync,existsSync,readdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {stripTypeScriptTypes} from 'node:module'
const {root,apps,services}={"apps":["admin-web","client-uniapp"],"root":"流病知源 - 线上版/","services":["api"]}
if(root)process.chdir(root)
const read=p=>readFileSync(p,'utf8')
const json=p=>JSON.parse(read(p))
const run=(cmd,...args)=>execFileSync(cmd,args,{stdio:'inherit'})
const dirs=apps.map(name=>'apps/'+name)
const files=dir=>readdirSync(dir,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>f.parentPath.replaceAll('\\','/')+'/'+f.name)
// The same package scripts run locally with frozen offline inputs and in CI.
function packages(fullBuild){
  const packageRunner=process.env.DUTY_PNPM_BIN||'pnpm'
  const script=(dir,key,...args)=>{
    if(json(dir+'/package.json').scripts?.[key])run(packageRunner,'--dir',dir,'run',key,...args)
  }
  for(const key of ['contracts:validate','contracts:generate'])script('.',key)
  for(const dir of dirs){
    const s=json(dir+'/package.json').scripts
    const build=s?.['build:mp-weixin']?'build:mp-weixin':'build'
    assert(s?.typecheck&&s[build],dir+' requires typecheck and build')
    script(dir,'sync:weui')
    script(dir,'typecheck')
    if(s['test:unit'])script(dir,'test:unit',...(/vitest/.test(s['test:unit'])?['--run']:[]))
    else script(dir,'test')
    if(fullBuild){
      script(dir,build)
      script(dir,'check:weui')
    }
  }
}
const task=process.argv[2]
if(task==='syntax'){
  for(const dir of dirs)for(const p of files(dir+'/src')){
    if(p.includes('/wxcomponents/'))continue
    if(p.endsWith('.json'))json(p)
    if(p.endsWith('.ts')&&!p.endsWith('.d.ts'))stripTypeScriptTypes(read(p),{mode:'transform',sourceUrl:p})
    if(p.endsWith('.vue'))for(const m of read(p).matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))stripTypeScriptTypes(m[1],{mode:'transform',sourceUrl:p})
  }
  for(const name of services){
    const base='services/'+name+'/src/main/java/'
    const sources=files(base).filter(p=>p.endsWith('.java'))
    assert(sources.length>0,base)
    for(const p of sources){
      const pkg=p.slice(base.length,p.lastIndexOf('/')).replaceAll('/','.')
      if(pkg)assert.equal(read(p).match(/^\s*package\s+([\w.]+)\s*;/m)?.[1],pkg,p)
    }
  }
}else if(task==='test'){
  for(const dir of dirs){
    if(existsSync(dir+'/scripts/check-weui.mjs'))run(process.execPath,dir+'/scripts/check-weui.mjs')
    const scripts=json(dir+'/package.json').scripts??{}
    // Package runners need the CI install. Standalone Node tests run in both gates.
    if(!scripts['test:unit']&&!scripts.test&&existsSync(dir+'/tests')){
      const tests=files(dir+'/tests').filter(p=>/\.test\.[cm]?js$/.test(p)).sort()
      if(tests.length)run(process.execPath,'--test',...tests)
    }
    const src=dir+'/src/'
    if(existsSync(src+'pages.json')){
      const pages=json(src+'pages.json').pages
      assert(pages.length>0,'empty pages')
      assert.equal(new Set(pages.map(p=>p.path)).size,pages.length,'duplicate route')
      for(const page of pages)assert(['.vue','.nvue','.uvue'].some(ext=>existsSync(src+page.path+ext)),page.path)
    }
  }
  for(const name of services){
    const path='services/'+name+'/src/main/resources/db/migration/'
    if(!existsSync(path))continue
    const versions=new Set()
    for(const file of readdirSync(path).filter(p=>/^V.*\.sql$/.test(p))){
      const v=file.split('__')[0]
      assert(!versions.has(v)&&read(path+file).trim(),'invalid or duplicate migration '+file)
      versions.add(v)
    }
  }
  if(existsSync('packages/contracts'))for(const p of files('packages/contracts').filter(p=>p.endsWith('.openapi.json')&&!p.includes('/node_modules/'))){
    const spec=json(p)
    assert(spec.openapi&&Object.keys(spec.paths).length,p)
    JSON.stringify(spec,(k,v)=>{
      if(k==='$ref'&&v.startsWith('#/'))assert(v.slice(2).split('/').reduce((x,s)=>x?.[s.replaceAll('~1','/').replaceAll('~0','~')],spec),v)
      return v
    })
  }
  const store=process.env.DUTY_PNPM_STORE
  if(store&&dirs.length){
    const testHarness=process.env.NODE_TEST_CONTEXT&&process.env.DUTY_SKIP_OFFLINE_INSTALL
    if(!testHarness){
      try{
        run(packageRunner,'install','--offline','--frozen-lockfile','--ignore-scripts','--store-dir',store,'--package-import-method=copy')
      }catch{
        console.error('Offline workspace inputs unavailable or lockfile mismatch')
        process.exit(126)
      }
    }
    packages(false)
  }else if(dirs.length){
    console.log('Deferred to CI: package typecheck and package tests')
  }
}else if(task==='services'){
  for(const name of services)run('mvn','-B','-ntp','-f','services/'+name+'/pom.xml','verify')
}else if(task==='ci'){
  const checks=existsSync('scripts')?readdirSync('scripts').filter(p=>/^verify(_v\d+)?\.py$/.test(p)):[]
  for(const file of checks){
    const path='scripts/'+file
    if(read(path).includes('jsonschema'))run('python3','-m','pip','install','jsonschema>=4,<5')
    run('python3',path)
  }
  const pm=json('package.json').packageManager
  assert(/^pnpm@\d+\.\d+\.\d+$/.test(pm),'pin pnpm in package.json')
  run('npm','install','--global',pm)
  run('pnpm','install','--frozen-lockfile')
  packages(true)
}else throw Error('unknown check')
console.log('passed',task==='test'?'workspace preflight':task,apps,services)
