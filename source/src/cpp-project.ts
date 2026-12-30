import {under,dir,resolve,base,language,Files} from './project'
const source=/\.(?:c|cc|cpp|cxx)$/i
const strip=(s:string)=>s.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,' ')
const includes=/^([ \t]*#[ \t]*include[ \t]*)(?:"([^"\n]+)"|<([^>\n]+)>)/gm
export function cppProject(files:Files,active:string){
  const sources=[...files.keys()].filter(p=>source.test(p))
  const mains=sources.filter(p=>/\bmain\s*\(/.test(strip(files.get(p)!)))
  let entry=active
  if(!mains.includes(entry)){
    let d=dir(active)
    while(d&&!mains.some(p=>under(p,d)))d=dir(d)
    const options=mains.filter(p=>under(p,d))
    if(options.length)entry=options.find(p=>dir(p)===d&&base(p)==='main.cpp')??options[0]
  }
  const root=dir(entry)
  const other=mains.map(dir).filter(p=>p!==root&&under(p,root))
  const pool=sources.filter(p=>p!==entry&&!mains.includes(p)&&under(p,root)&&!other.some(folder=>under(p,folder)))
  const paths=new Map<string,string>()
  const included=new Set<string>()
  const extra:{filename:string,contents:string}[]=[]
  const mapped=(p:string)=>{
    if(!paths.has(p))paths.set(p,'platen'+paths.size+(source.test(p)?'.cpp':'.hpp'))
    return paths.get(p)!
  }
  const rewrite=(p:string):string=>{
    const value=files.get(p)!
    const text=value.replace(includes,(all,prefix,local,sys)=>{
      const ref=local||sys
      const path=[resolve(p,ref),resolve(entry,ref),resolve('',ref)].find(q=>files.has(q)&&language(q)==='C++')
      if(!path)return all
      included.add(path)
      const known=paths.has(path)
      const name=mapped(path)
      if(!known)extra.push({filename:name,contents:rewrite(path)})
      return prefix+'"'+name+'"'
    })
    return '#line 1 "'+p+'"\n'+text
  }
  if(!files.get(entry)?.trim())throw Error('Hãy viết mã C++ trước khi chạy.')
  mapped(entry)
  const code=rewrite(entry)
  for(const p of pool){
    if(!paths.has(p))extra.push({filename:mapped(p),contents:rewrite(p)})
  }
  const units=pool.filter(p=>!included.has(p)).map(mapped)
  const all=[code,...extra.map(f=>f.contents)].join('\n')
  if(new TextEncoder().encode(all).length>500000)throw Error('Mã C++ vượt 500 KB. Tách các bài vào thư mục riêng.')
  return {code,entry,all,extra,units,paths:[...paths.keys()]}
}
