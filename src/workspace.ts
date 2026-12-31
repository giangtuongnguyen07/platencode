import {createElement, Folder, FolderOpen, ChevronRight, FileText, FileCode2, FileImage, Pencil, Trash2, X, Hash, Braces, CodeXml, LockKeyhole, LockKeyholeOpen} from 'lucide'
import {strToU8, zipSync} from 'fflate'
import {base,dir,parents,language,under,demo,Files} from './project'
const $=(id:string)=>document.getElementById(id)!
const button=(id:string)=>$(id) as HTMLButtonElement
function action(title:string,fn:()=>void,icon?:Parameters<typeof createElement>[0]){
  const b=document.createElement('button')
  b.title=title
  b.setAttribute('aria-label',title)
  b.onclick=fn
  if(icon)b.append(createElement(icon))
  return b
}
function label(path:string){
  const span=document.createElement('span')
  span.textContent=base(path)
  return span
}
const fileIcon=(p:string)=>{
  const icon=createElement(({'C++':FileCode2,HTML:CodeXml,CSS:Hash,JavaScript:Braces,'Ảnh':FileImage})[language(p)]||FileText)
  icon.setAttribute('data-lang',language(p))
  return icon
}
type Stored={files:[string,string][], folders:string[], tabs:string[], active:string, folded:string[], hidden:boolean}
const valid=(p:string)=>p.length<=240 && p.split('/').every(part=>part&&part.trim()===part&&!/[<>:"|?*\x00-\x1f\\]|\.$/.test(part)&&!/^(__proto__|constructor|prototype|con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part))
const handheld=matchMedia('(max-width:1050px)')
const imageBytes=(s:string)=>Uint8Array.from(atob(s.split(',')[1]),c=>c.charCodeAt(0))
export class Workspace {
  live:any=null
  files:Files
  folders:Set<string>
  tabs:string[]
  active:string
  folded:Set<string>
  selected=''
  hidden:boolean
  onSwitch=(path:string,remap:(path:string)=>string)=>{}
  onChange=(edited:boolean)=>{}
  toast=(text:string)=>{}
  download=(name:string,data:Uint8Array|string)=>{}
  constructor(d:Stored|undefined,sample:string){
    this.files=new Map(d?.files??[['main.cpp',sample],...demo])
    this.folders=new Set(d?.folders??['web'])
    this.active=d?.active??'main.cpp'
    this.tabs=d?.tabs??['main.cpp','web/index.html','web/style.css','web/app.js']
    this.folded=new Set(d?.folded)
    this.hidden=d?.hidden??false
  }
  data():Stored{
    return {files:[...this.files],folders:[...this.folders],tabs:this.tabs,active:this.active,folded:[...this.folded],hidden:this.hidden}
  }
  start(){
    this.toggle(!this.hidden&&!handheld.matches)
    $('explore').onclick=()=>{
      const open=document.body.classList.contains('expanded')||!document.body.classList.contains('treeOpen')
      if(document.body.classList.contains('expanded'))button('focus').click()
      this.toggle(open)
      this.onChange(false)
    }
    handheld.onchange=()=>this.toggle(!handheld.matches&&!this.hidden)
    $('root').onclick=()=>{this.selected='';this.render()}
    $('tree').onclick=e=>{if(e.target===$('tree')){this.selected='';this.render()}}
    for(const id of ['newFile','plus','create','startFile'])$(id).onclick=()=>this.prompt('new')
    for(const id of ['createFolder','newFolder'])$(id).onclick=()=>this.prompt('folder')
    for(const id of ['open','startOpen'])$(id).onclick=()=>$('cppFile').click()
    for(const id of ['openFolder','importFolder'])$(id).onclick=()=>$('folderInput').click()
    for(const id of ['cppFile','folderInput']){
      const input=$(id) as HTMLInputElement
      input.onchange=()=>{const items=Array.from(input.files||[]);input.value='';this.import(items,id==='folderInput').catch(e=>this.toast(e.message))}
    }
    $('zip').onclick=$('export').onclick=()=>{
      const entries:Record<string,Uint8Array>=Object.create(null)
      for(const d of this.folders)entries[d+'/']=new Uint8Array(0)
      for(const [p,value] of this.files)entries[p]=language(p)==='Ảnh'?imageBytes(value):strToU8(value)
      this.download('Platen-Studio-du-an.zip',zipSync(entries,{level:4}))
    }
    $('save').onclick=()=>{if(this.active)this.download(base(this.active),this.files.get(this.active)!)}
    $('cancelName').onclick=()=>($('naming') as HTMLDialogElement).close()
    $('tabs').onwheel=e=>{if(e.deltaY){$('tabs').scrollLeft+=e.deltaY;e.preventDefault()}}
    new ResizeObserver(()=>this.revealTab()).observe($('tabs'))
    document.addEventListener('pointerdown',e=>{
      if(handheld.matches&&!(e.target as HTMLElement).closest('nav,#explore,dialog'))this.toggle(false)
    })
    this.render()
  }
  toggle(open:boolean){
    if(!handheld.matches)this.hidden=!open
    document.body.classList.toggle('treeOpen',open)
    $('explore').setAttribute('aria-pressed',String(open))
  }
  show(path:string,remap=(p:string)=>p,edit=false,focus=true){
    this.active=path
    if(path&&!this.tabs.includes(path))this.tabs.push(path)
    this.selected=dir(path)
    parents(path).forEach(p=>this.folded.delete(p))
    this.onSwitch(path,remap)
    this.render()
    this.onChange(edit)
    this.live?.switched()
    if(handheld.matches&&focus)this.toggle(false)
  }
  close(p:string){
    const idx=this.tabs.indexOf(p)
    this.tabs.splice(idx,1)
    if(this.active===p)this.show(this.tabs[Math.min(idx,this.tabs.length-1)]||'')
    else {this.render();this.onChange(false)}
  }
  prompt(mode:'new'|'folder'|'move'|'remove',old=''){
    if(this.live?.blocked(old))return this.toast('Trưởng nhóm đã khóa tệp này.')
    const dialog=$('naming') as HTMLDialogElement
    const input=$('path') as HTMLInputElement
    const hint=$('guidance')
    const del=mode==='remove'
    dialog.querySelector('h2')!.textContent=({new:'Tệp mới',folder:'Thư mục mới',move:'Đổi tên hoặc di chuyển',remove:'Xóa khỏi dự án?'})[mode]
    input.value=old||(this.selected?this.selected+'/':'')
    input.hidden=del
    input.placeholder=mode==='folder'?'src':'src/main.cpp'
    hint.textContent=del?old+(this.folders.has(old)?' và tất cả tệp bên trong':''):'Dùng / để tạo thư mục con. Ví dụ web/css/style.css'
    $('confirmName').textContent=del?'Xóa':old?'Lưu':'Tạo'
    $('confirmName').classList.toggle('danger',del)
    $('nameForm').onsubmit=e=>{
      e.preventDefault()
      const path=del?'':input.value.trim().replaceAll('\\','/')
      const folder=mode==='folder'||this.folders.has(old)
      if(!del&&(!valid(path)||(!folder&&(language(path)==='Ảnh'||language(old)==='Ảnh')))){
        hint.textContent='Hãy nhập đường dẫn văn bản hợp lệ. Dùng Mở tệp để thêm ảnh.'
        return
      }
      if(old&&old===path){dialog.close();return}
      if(!del&&(this.files.has(path)||this.folders.has(path)||parents(path).some(d=>this.files.has(d))||(old&&under(path,old)))){
        hint.textContent='Đường dẫn đã tồn tại hoặc trùng với một tệp khác.'
        return
      }
      dialog.close()
      if(this.live){
        if(old)this.live.queue({kind:del?'remove':'move',path:old,to:path})
        else this.live.queue({kind:'add',files:folder?[]:[[path,'']],folders:[...parents(path).filter(p=>!this.folders.has(p)),...(folder?[path]:[])]})
        return
      }
      if(old){
        const rename=(p:string)=>under(p,old)?(del?'':path+p.slice(old.length)):p
        this.files=new Map([...this.files].map(([p,v]):[string,string]=>[rename(p),v]).filter(([p])=>p))
        this.folders=new Set([...this.folders].map(rename).filter(Boolean))
        this.folded=new Set([...this.folded].map(rename).filter(Boolean))
        this.tabs=this.tabs.map(rename).filter(Boolean)
        parents(path).forEach(p=>this.folders.add(p))
        this.show(rename(this.active)||this.tabs.at(-1)||'',rename,true,false)
        return
      }
      parents(path).forEach(p=>{this.folders.add(p);this.folded.delete(p)})
      if(folder){this.folders.add(path);this.selected=path;this.render();this.onChange(true)}
      else {this.files.set(path,'');this.show(path,undefined,true)}
    }
    dialog.showModal()
    if(del)$('cancelName').focus()
    else {input.focus();input.setSelectionRange(old?dir(old).length+(dir(old)?1:0):input.value.length,input.value.length)}
  }
  async import(items:File[],folder:boolean){
    const live=this.live
    const list=items.filter(f=>!/(^|\/)(?:node_modules|\.git|\.vscode|\.cache)\//i.test(f.webkitRelativePath)&&/\.(?:cpp|cc|cxx|c|hh|h|hpp|hxx|ipp|tpp|html?|css|js|mjs|txt|json|md|csv|in|inp|out|svg|png|jpe?g|gif|webp|ico)$/i.test(f.name))
    if(!list.length)throw Error('Không tìm thấy tệp mã nguồn hoặc hình ảnh được hỗ trợ.')
    if(list.length>350||list.reduce((n,f)=>n+f.size,0)>1500000)throw Error('Chọn tối đa 350 tệp, tổng dung lượng 1,5 MB mỗi lần mở.')
    const loaded:[string,string][]=[]
    let target=folder?'':this.selected
    if(!folder&&list.some(f=>this.files.has((target?target+'/':'')+f.name)||this.folders.has((target?target+'/':'')+f.name))){
      const prefix=(target?target+'/':'')+'Tệp mở '
      let n=1
      do{target=prefix+n++}while(this.files.has(target)||this.folders.has(target))
    }
    for(const f of list){
      const path=folder?f.webkitRelativePath:(target?target+'/':'')+f.name
      if(!valid(path))throw Error('Tên tệp không hợp lệ: '+path)
      let data:string
      if(language(path)==='Ảnh'){
        data=await new Promise<string>((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result));r.onerror=()=>rej(Error('Không đọc được ảnh.'));r.readAsDataURL(f)})
      }else data=await f.text()
      if(data.includes('\0'))throw Error('Không đọc được tệp văn bản '+path)
      loaded.push([path,data])
    }
    const taken=(p:string)=>this.files.has(p)||this.folders.has(p)
    const root=loaded[0][0].split('/')[0]
    let renamed=root
    if(folder)for(let i=2;taken(renamed);i++)renamed=root+'-'+i
    let count=0,first='',skipped=items.length-list.length
    const added=[],folders=new Set<string>()
    if(live!==this.live)return
    for(let [path,data] of loaded){
      if(folder)path=renamed+path.slice(root.length)
      if(taken(path)||parents(path).some(d=>this.files.has(d))){skipped++;continue}
      if(live){
        parents(path).forEach(p=>{if(!this.folders.has(p))folders.add(p)})
        added.push([path,data])
      }else{
        parents(path).forEach(p=>this.folders.add(p))
        this.files.set(path,data)
      }
      if(language(path)!=='Ảnh'&&(!first||/^(main\.cpp|index\.html)$/i.test(base(path))))first=path
      count++
    }
    if(live){if(added.length)live.queue({kind:'add',files:added,folders:[...folders]});return}
    this.show(first||this.active,undefined,true)
    this.toast('Đã mở '+count+' tệp'+(skipped?' · Bỏ qua '+skipped+' tệp trùng tên hoặc không hỗ trợ':''))
  }
  revealTab(){
    const tabs=$('tabs')
    const active=tabs.querySelector<HTMLElement>('.active')
    if(active){
      const rect=active.getBoundingClientRect(),wrap=tabs.getBoundingClientRect()
      if(rect.right>wrap.right)tabs.scrollLeft+=rect.right-wrap.right
      if(rect.left<wrap.left)tabs.scrollLeft-=wrap.left-rect.left
    }
  }
  render(){
    const current=this.active
    document.title=(current?base(current)+' · ':'')+'Platen Studio'
    const tabs=$('tabs')
    tabs.replaceChildren()
    for(const path of this.tabs){
      const tab=document.createElement('div')
      tab.className='tab'+(path===current?' active':'')
      tab.dataset.file=path
      const open=action(path,()=>this.show(path))
      open.setAttribute('role','tab')
      open.setAttribute('aria-selected',String(path===current))
      open.append(fileIcon(path),label(path))
      if(this.live?.locks.has(path))open.append(createElement(LockKeyhole))
      if(this.tabs.some(p=>p!==path&&base(path)===base(p))&&dir(path)){
        const small=document.createElement('small');small.textContent=dir(path);open.append(small)
      }
      tab.append(open,action('Đóng '+path,()=>this.close(path),X))
      tab.onauxclick=e=>{if(e.button===1)this.close(path)}
      tabs.append(tab)
    }
    this.revealTab()
    $('empty').hidden=!!current
    document.querySelector<HTMLElement>('.sheet')!.hidden=!current
    $('language').textContent=language(current)
    const isCpp=language(current)==='C++'
    $('language').hidden=isCpp||!current
    $('cppSelect').hidden=!isCpp
    $('remote').hidden=!isCpp
    $('local').hidden=isCpp
    $('attach').hidden=!isCpp
    for(const id of ['save','find','line','comment','complete'])button(id).disabled=!current
    button('run').disabled=(!current||language(current)==='Văn bản')&&!button('run').classList.contains('busy')
    const tree=$('tree')
    tree.replaceChildren()
    const sorted=[...[...this.folders].sort(),...[...this.files.keys()].sort()]
    const branch=(parent:string,depth:number)=>{
      for(const path of sorted){
        if(dir(path)!==parent)continue
        const folder=this.folders.has(path),folded=this.folded.has(path)
        const row=document.createElement('div')
        row.className='row'+(path===current?' active':'')+(path===this.selected?' chosen':'')
        row.dataset.file=path
        row.style.paddingLeft=8+depth*14+'px'
        const open=action(path,()=>{
          if(folder){
            this.selected=path
            if(folded)this.folded.delete(path);else this.folded.add(path)
            this.render()
            this.onChange(false)
          }else if(language(path)==='Ảnh')this.download(base(path),imageBytes(this.files.get(path)!))
          else this.show(path)
        })
        if(folder){
          open.setAttribute('aria-expanded',String(!folded))
          open.append(createElement(ChevronRight),createElement(folded?Folder:FolderOpen))
        }else open.append(fileIcon(path))
        open.append(label(path))
        row.append(open)
        if(!folder&&this.live?.locks.has(path))open.append(createElement(LockKeyhole))
        if(!folder&&this.live?.owner)row.append(action((this.live.locks.has(path)?'Mở khóa ':'Khóa ')+path,()=>this.live.toggleLock(path),this.live.locks.has(path)?LockKeyhole:LockKeyholeOpen))
        if(!this.live?.blocked(path)){
          if(language(path)!=='Ảnh'||folder)row.append(action('Đổi tên '+path,()=>this.prompt('move',path),Pencil))
          row.append(action('Xóa '+path,()=>this.prompt('remove',path),Trash2))
        }
        tree.append(row)
        if(folder&&!folded)branch(path,depth+1)
      }
    }
    branch('',0)
    this.live?.decorate()
    button('root').title=this.selected?'Thư mục hiện tại: '+this.selected+' · Nhấn để trở về gốc':'Thư mục gốc'
    for(const id of ['newFile','newFolder','plus'])button(id).title=(id==='newFolder'?'Thư mục mới':'Tệp mới')+(this.selected?' trong '+this.selected:' ở gốc')
  }
}
