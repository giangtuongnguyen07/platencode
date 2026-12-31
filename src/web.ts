import {parse} from 'es-module-lexer/js'
import {resolve,dir,base,language,Files} from './project'
const url=(mime:string,s:string)=>'data:'+mime+';charset=utf-8,'+encodeURIComponent(s).replace(/'/g,'%27')
const mimeJS='text/javascript'
const external=/^(?:[a-z]+:|\/\/|#)/i
function path(from:string,ref:string){
  if(!ref||external.test(ref.trim()))return ''
  try{return resolve(from,decodeURIComponent(ref.split(/[?#]/)[0]))}catch{return ''}
}
function pageEntry(files:Files,file:string){
  if(language(file)==='HTML')return file
  const pages=[...files.keys()].filter(p=>language(p)==='HTML')
  const score=(p:string)=>(dir(p)===dir(file)?10:0)+(base(p)==='index.html'?1:0)
  pages.sort((a,b)=>score(b)-score(a))
  const seen=new Set<string>()
  function uses(p:string):boolean{
    if(seen.has(p))return false
    seen.add(p)
    const src=files.get(p)!
    const refs=[...src.matchAll(/(?:\b(?:src|href)\s*=\s*|\b(?:from|import)\s*\(?\s*|@import\s*(?:url\()?)[\x22']([^\x22']+)[\x22']/gi)]
    return refs.some(m=>{
      const dep=path(p,m[1])
      return dep===file||(files.has(dep)&&/\.(?:css|m?js)$/i.test(dep)&&uses(dep))
    })
  }
  return pages.find(uses)||''
}
// This function is serialized into an opaque-origin preview, never called in the editor.
function bridge(key:string){
  let total=0
  const send=(kind:string,...args:unknown[])=>{
    if(++total>600)return
    const text=args.map(v=>{try{return typeof v==='string'?v:v instanceof Error?v.message:JSON.stringify(v)??String(v)}catch{return String(v)}}).join(' ').slice(0,4000)
    parent.postMessage({key,kind,text},'*')
  }
  for(const method of ['log','info','warn','error','debug'] as const)console[method]=(...v:unknown[])=>send(method,...v)
  addEventListener('error',(e:ErrorEvent)=>{
    const node=e.target as HTMLElement
    send('error',e.message?e.message+(e.lineno?' · dòng '+e.lineno:''):'Không tải được '+(node.dataset?.file||node.tagName||'tài nguyên'))
  },true)
  addEventListener('unhandledrejection',e=>send('error',e.reason))
  addEventListener('click',e=>{
    const a=(e.target as Element)?.closest?.('a[data-page]') as HTMLElement|null
    if(a&&!e.defaultPrevented){e.preventDefault();send('navigate',a.dataset.page)}
  })
  addEventListener('load',()=>send('ready'))
}
export function startWeb(container:HTMLElement, original:Files, active:string, report:(kind:string,text:string)=>void){
  const files=new Map(original)
  const key=crypto.randomUUID()
  const iframe=document.createElement('iframe')
  iframe.title='Kết quả web'
  iframe.setAttribute('sandbox','allow-scripts')
  iframe.referrerPolicy='no-referrer'
  function render(entry:string){
    const html=language(entry)==='HTML'
    const style=language(entry)==='CSS'
    const src=html?files.get(entry)!:style?'<main><h1>Tiêu đề</h1><p>Nội dung mẫu</p><button>Nút bấm</button></main>':''
    const doc=document.implementation.createHTMLDocument('')
    doc.documentElement.innerHTML=src
    doc.querySelectorAll('base,meta[http-equiv]').forEach(n=>n.remove())
    const absent=new Set<string>()
    function asset(p:string,ref:string){
      const name=path(p,ref)
      if(!name)return ref
      if(!files.has(name)){absent.add(name);return ref}
      if(language(name)==='Ảnh')return files.get(name)!
      if(name.endsWith('.svg'))return url('image/svg+xml',files.get(name)!)
      return ref
    }
    function css(p:string,text:string,seen=new Set<string>()):string{
      if(seen.has(p))return ''
      const stack=new Set(seen).add(p)
      const changed=text.replace(/url\(\s*["']?([^"')]+?)["']?\s*\)/gi,(all,ref)=>{
        const data=asset(p,ref)
        return data===ref?all:'url("'+data+'")'
      })
      return changed.replace(/@import\s*(?:url\()?\s*["']?([^"'\s);]+)["']?\s*\)?/gi,(all,ref)=>{
        const dep=path(p,ref)
        return language(dep)==='CSS'&&files.has(dep)?'@import url("'+url('text/css',css(dep,files.get(dep)!,stack))+'")':all
      })
    }
    const imports:Record<string,string>=Object.create(null)
    function script(p:string,text:string):string{
      try{
        const [list]=parse(text)
        for(const item of [...list].reverse()){
          if(!('specifier' in item)||!item.specifier)continue
          const dep=path(p,item.specifier)
          if(!dep)continue
          if(!files.has(dep)){absent.add(dep);continue}
          const name='platen/'+encodeURIComponent(dep)
          if(!(name in imports)){
            imports[name]=''
            imports[name]=url(mimeJS,script(dep,files.get(dep)!))
          }
          const id=item.type==='dynamic'?JSON.stringify(name):name
          text=text.slice(0,item.start)+id+text.slice(item.end)
        }
      }catch{}
      return text
    }
    if(!html){
      const node=doc.createElement(style?'link':'script')
      if(style){node.setAttribute('rel','stylesheet');node.setAttribute('href',base(entry))}
      else{node.setAttribute('src',base(entry));node.setAttribute('type','module')}
      doc.body.append(node)
    }
    for(const node of doc.querySelectorAll('link[href]')){
      const ref=node.getAttribute('href')!
      const dep=path(entry,ref)
      if(node.getAttribute('rel')?.toLowerCase()==='stylesheet'&&dep){
        if(!files.has(dep)){absent.add(dep);node.remove();continue}
        node.setAttribute('href',url('text/css',css(dep,files.get(dep)!)))
      }else node.setAttribute('href',asset(entry,ref))
    }
    for(const node of doc.querySelectorAll('style'))node.textContent=css(entry,node.textContent||'')
    for(const node of doc.querySelectorAll('[style]'))node.setAttribute('style',css(entry,node.getAttribute('style')!))
    for(const node of doc.querySelectorAll('img[src],source[src],video[poster]')){
      const attr=node.hasAttribute('poster')?'poster':'src'
      node.setAttribute(attr,asset(entry,node.getAttribute(attr)!))
    }
    for(const a of doc.querySelectorAll('a[href]')){
      const p=path(entry,a.getAttribute('href')!)
      if(language(p)==='HTML'&&files.has(p)){a.setAttribute('data-page',p);a.setAttribute('href','#')}
    }
    for(const node of doc.querySelectorAll('script')){
      const ref=node.getAttribute('src')
      const dep=ref?path(entry,ref):''
      if(ref&&!dep)continue
      if(dep&&!files.has(dep)){node.remove();absent.add(dep);continue}
      if(!dep&&node.type!=='module')continue
      const text=dep?files.get(dep)!:node.textContent||''
      const content=node.type==='module'?script(dep||entry,text):text
      node.textContent=''
      node.removeAttribute('integrity')
      node.dataset.file=dep||entry
      node.setAttribute('src',url(mimeJS,content))
    }
    const policy=doc.createElement('meta')
    policy.httpEquiv='Content-Security-Policy'
    policy.content="default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src data: blob:; font-src data:; media-src data:; base-uri 'none'; form-action 'none'"
    const hook=doc.createElement('script')
    hook.textContent='('+bridge.toString()+')('+JSON.stringify(key)+');'
    const map=doc.createElement('script')
    map.type='importmap'
    map.textContent=JSON.stringify({imports}).replace(/</g,'\\u003c')
    doc.head.prepend(policy,hook,map)
    report('page',entry)
    for(const p of absent)report('error','Thiếu tệp '+p)
    iframe.srcdoc='<!doctype html>'+doc.documentElement.outerHTML
  }
  const listener=(e:MessageEvent)=>{
    if(e.source!==iframe.contentWindow||e.data?.key!==key||typeof e.data?.text!=='string')return
    const {kind,text}=e.data
    if(kind==='navigate'){
      if(files.has(text)&&language(text)==='HTML')render(text)
    }else report(kind,text)
  }
  const entry=pageEntry(files,active)||active
  render(entry)
  window.addEventListener('message',listener)
  container.replaceChildren(iframe)
  return ()=>{window.removeEventListener('message',listener);iframe.remove()}
}
