import {Annotation,ChangeSet,Compartment,EditorState,StateEffect,StateField,Text,Transaction} from '@codemirror/state'
import {EditorView,Decoration,WidgetType} from '@codemirror/view'
import {createElement,LockKeyhole,LockKeyholeOpen} from 'lucide'
import {base,dir,language,parents,under} from './project'
import type {Workspace} from './workspace'
export type Person={id:string,name:string,avatar:string}
type Peer={uid:string,name:string,client:string,path:string,pos:number,updated:number}
type Pending={token:string,op:any,sent?:boolean}
const $=(id:string)=>document.getElementById(id)!
export const remoteChange=Annotation.define<boolean>()
export const readAccess=new Compartment()
const showPeers=StateEffect.define<{pos:number,name:string,color:string}[]>()
class Cursor extends WidgetType {
  constructor(readonly name:string,readonly color:string){super()}
  eq(other:Cursor){return this.name===other.name&&this.color===other.color}
  toDOM(){
    const span=document.createElement('span')
    span.className='peerCaret'
    span.style.setProperty('--peer',this.color)
    const label=document.createElement('span')
    label.textContent=this.name
    span.appendChild(label)
    return span
  }
}
export const liveExtensions=[StateField.define({
  create:()=>Decoration.none,
  update(set,tr){
    for(const e of tr.effects)if(e.is(showPeers)){
      return Decoration.set(e.value.map(cursor=>Decoration.widget({side:1,widget:new Cursor(cursor.name,cursor.color)}).range(Math.min(tr.newDoc.length,cursor.pos))),true)
    }
    return set.map(tr.changes)
  },
  provide:f=>EditorView.decorations.from(f)
})]
export function avatar(person:Person,color?:string){
  const node=document.createElement('span')
  node.className='portrait'
  node.textContent=Array.from(person.name.trim())[0]?.toLocaleUpperCase()||'P'
  if(color)node.style.setProperty('--peer',color)
  if(person.avatar){
    const img=document.createElement('img')
    img.src=person.avatar;img.alt=person.name
    node.replaceChildren(img)
  }
  node.title=person.name
  return node
}
export async function api(action:string,data:any={},keepalive=false){
  const response=await fetch('/api',{method:'POST',headers:{'X-Platen':'1','Content-Type':'application/json'},body:JSON.stringify({action,...data}),cache:'no-store',keepalive,signal:AbortSignal.timeout(15000)})
  const res=await response.json()
  if(!response.ok)throw Object.assign(new Error(res.error||'Không kết nối được với phòng.'),{status:response.status})
  return res
}
const palette=['#5dbaf7','#ff986f','#ac92ff','#50d2ad','#f0c663','#ff86be','#80d865','#62d5ea']
export class Room {
  client=crypto.randomUUID()
  owner:boolean
  locks:Set<string>
  confirmed:Map<string,string>
  queueList:Pending[]=[]
  peers:Peer[]=[]
  members:Person[]
  timer:number
  busy=false
  stopped=false
  lastHere=''
  heartbeat=0
  online=true
  previous=''
  lastMarks=''
  rev:number
  constructor(public p:Workspace,public view:EditorView,public me:Person,public data:any){
    this.owner=data.owner===me.id
    this.locks=new Set(data.locks)
    this.confirmed=new Map(data.files)
    this.rev=data.rev
    this.members=data.members
  }
  get id(){return this.data.id}
  get pending(){return this.queueList.length>0}
  start(){
    const p=this.p
    p.live=this
    p.files=new Map(this.data.files);p.folders=new Set(this.data.folders)
    p.folded.clear();p.tabs=[]
    const first=[...p.files.keys()].find(x=>language(x)!=='Ảnh')||''
    const active=new URLSearchParams(location.search).get('file')||''
    $('roomBar').hidden=false
    $('roomBar').querySelector('span')!.textContent=this.data.title
    $('roomBar').title=this.data.title
    $('autosave').title='Đồng bộ dự án nhóm'
    document.body.classList.add('inRoom')
    $('lockBtn').onclick=()=>this.toggleLock(p.active)
    p.show(p.files.has(active)&&language(active)!=='Ảnh'?active:first,()=>'',false,false)
    this.status()
    window.addEventListener('beforeunload',e=>{if(this.pending){e.preventDefault();e.returnValue=true}})
    window.addEventListener('pagehide',()=>{api('bye',{id:this.id,client:this.client},true).catch(()=>{})})
    document.addEventListener('visibilitychange',()=>this.schedule(0))
    window.addEventListener('online',()=>this.schedule(0))
    this.schedule(0)
  }
  color(id:string){
    const i=Math.max(0,this.members.findIndex(m=>m.id===id))
    return palette[i]||'hsl('+Math.round(i*137.5%360)+' 72% 63%)'
  }
  status(){
    const el=$('autosave')
    el.lastElementChild!.textContent=this.stopped?'Đã ngắt':!this.online?'Đang kết nối lại':this.pending?'Đang lưu':'Đã đồng bộ'
    el.classList.toggle('unsynced',!this.online||this.pending||this.stopped)
  }
  blocked(path:string){return !!path&&!this.owner&&[...this.locks].some(p=>under(p,path))}
  toggleLock(path:string){
    if(this.owner&&path)this.queue({kind:'lock',path,locked:!this.locks.has(path)})
  }
  edit(path:string,change:ChangeSet){
    const last=this.queueList.at(-1)
    if(last&&!last.sent&&last.op.kind==='edit'&&last.op.path===path){
      last.op.changes=ChangeSet.fromJSON(last.op.changes).compose(change).toJSON()
    }else this.queueList.push({token:crypto.randomUUID(),op:{kind:'edit',path,changes:change.toJSON()}})
    this.status()
    this.schedule(90)
  }
  queue(op:any){
    if(this.stopped)return this.p.toast('Phiên làm việc đã kết thúc.')
    this.queueList.push({token:crypto.randomUUID(),op})
    this.status()
    this.schedule(0)
  }
  moved(){this.schedule(115)}
  switched(){
    this.decorate()
    this.lastMarks=''
    this.marks()
    this.schedule(0)
  }
  schedule(ms:number){
    if(this.busy||this.stopped)return
    if(this.timer&&ms>0&&this.due<=Date.now()+ms)return
    clearTimeout(this.timer);this.due=Date.now()+ms
    this.timer=window.setTimeout(()=>this.sync(),ms)
  }
  due=0
  decorate(){
    document.body.style.setProperty('--my-cursor',this.color(this.me.id))
    const path=this.p.active, locked=this.locks.has(path),v=this.view
    const button=$('lockBtn') as HTMLButtonElement
    button.hidden=!path||(!locked&&!this.owner)
    button.disabled=!this.owner
    button.title=this.owner?(locked?'Mở khóa sửa':'Khóa sửa tệp'):'Trưởng nhóm đã khóa sửa'
    button.setAttribute('aria-label',button.title)
    button.setAttribute('aria-pressed',String(locked))
    button.replaceChildren(createElement(locked?LockKeyhole:LockKeyholeOpen))
    const readOnly=this.stopped||locked&&!this.owner
    if(v.state.readOnly!==readOnly)v.dispatch({effects:readAccess.reconfigure([EditorState.readOnly.of(readOnly),EditorView.editable.of(!readOnly)])})
    $('editor').classList.toggle('readonly',readOnly)
    for(const tab of document.querySelectorAll<HTMLElement>('.tab[data-file],.row[data-file]')){
      tab.querySelector('.colorDots')?.remove()
      const peers=this.peers.filter(peer=>peer.path===tab.dataset.file)
      if(!peers.length)continue
      const dots=document.createElement('span')
      dots.className='colorDots'
      dots.title=peers.map(peer=>peer.name).join(', ')
      for(const person of peers.slice(0,3)){
        const i=document.createElement('i')
        i.style.background=this.color(person.uid);dots.append(i)
      }
      tab.firstElementChild!.append(dots)
    }
  }
  marks(){
    const list=this.peers.filter(peer=>peer.path===this.p.active&&!!peer.path).map(peer=>({pos:peer.pos,name:peer.name,color:this.color(peer.uid)}))
    const k=JSON.stringify(list)
    if(k!==this.lastMarks){this.lastMarks=k;this.view.dispatch({effects:showPeers.of(list)})}
  }
  updatePeople(peers:Peer[]){
    const changed=JSON.stringify(peers.map(p=>[p.client,p.path,p.updated,p.name]).sort())
    let render=false
    for(const peer of peers){
      if(!this.peers.some(q=>q.client===peer.client&&q.path===peer.path)&&this.p.files.has(peer.path)&&!this.p.tabs.includes(peer.path)&&language(peer.path)!=='Ảnh'){
        this.p.tabs.push(peer.path);render=true
      }
    }
    this.peers=peers
    if(render)this.p.render()
    if(this.previous!==changed){
      this.previous=changed
      const draw=()=>{
        const box=$('collaborators')
        box.replaceChildren()
        for(const peer of this.peers.slice(0,5)){
          const b=document.createElement('button')
          const member=this.members.find(u=>u.id===peer.uid)
          b.title=peer.name+' · '+(peer.path||'Đang trực tuyến')
          b.append(avatar(member||{name:peer.name,id:peer.uid,avatar:''},this.color(peer.uid)))
          b.onclick=()=>{if(this.p.files.has(peer.path))this.p.show(peer.path)}
          box.append(b)
        }
        this.decorate();this.marks()
      }
      draw()
      if(peers.length)api('members',{id:this.id}).then(m=>{this.members=m;draw()}).catch(()=>{})
    }
    this.marks()
  }
  rescue(path:string){
    const text=this.p.files.get(path)
    if(text===undefined)return
    try{sessionStorage.setItem('rescue.'+this.id+'.'+path,text)}catch{this.p.download(base(path),text)}
    this.p.toast('Có thay đổi chưa gửi được. Mở Nhóm để tải bản khôi phục.')
  }
  restoreFile(path:string){
    this.rescue(path)
    this.queueList=this.queueList.filter(item=>item.op.path!==path||item.op.kind!=='edit')
    this.p.files.set(path,this.confirmed.get(path)!)
    if(path===this.p.active)this.p.show(path,undefined,false,false)
  }
  apply(event:any){
    const {op,stamp,rev}=event
    if(rev!==this.rev+1)throw Error('Thiếu phiên bản')
    const first=this.queueList[0]
    const own=first&&stamp===this.me.id+':'+first.token
    if(own)this.queueList.shift()
    const p=this.p,path=op.path
    if(op.kind==='edit'){
      const doc=Text.of(this.confirmed.get(path)!.split('\n'))
      this.confirmed.set(path,ChangeSet.fromJSON(op.changes).apply(doc).toString())
    }
    if(op.kind==='edit'&&!own){
      let patch=ChangeSet.fromJSON(op.changes)
      // Rebase all unconfirmed local changes, preserving both sides of simultaneous inserts.
      for(const item of this.queueList){
        if(item.op.kind!=='edit'||item.op.path!==path)continue
        const local=ChangeSet.fromJSON(item.op.changes)
        item.op.changes=local.map(patch).toJSON()
        patch=patch.map(local,true)
      }
      if(path===p.active)this.view.dispatch({changes:patch,annotations:[remoteChange.of(true),Transaction.addToHistory.of(false)]})
      else p.files.set(path,patch.apply(Text.of(p.files.get(path)!.split('\n'))).toString())
    }
    if(op.kind==='lock'){
      if(op.locked)this.locks.add(path);else this.locks.delete(path)
      p.render()
      if(!this.owner&&op.locked&&this.queueList.some(q=>q.op.kind==='edit'&&q.op.path===path))this.restoreFile(path)
      else if(!own)p.toast((op.locked?'Đã khóa sửa ':'Đã mở khóa ')+base(path))
    }
    if(op.kind==='add'){
      for(const folder of op.folders)p.folders.add(folder)
      for(const [name,value] of op.files){
        p.files.set(name,value.replace(/\r\n?/g,'\n'))
        this.confirmed.set(name,p.files.get(name)!)
      }
      const open=op.files.find(([file])=>language(file)!=='Ảnh')
      if(own&&open)p.show(open[0])
      else{
        if(own&&op.folders.length){
          p.selected=op.folders.at(-1)
          parents(p.selected).forEach(q=>p.folded.delete(q))
        }
        p.render()
      }
    }
    if(op.kind==='remove'||op.kind==='move'){
      const map=(q:string)=>!under(q,path)?q:op.kind==='remove'?'':op.to+q.slice(path.length)
      this.queueList=this.queueList.filter(item=>{
        if(!item.op.path)return true
        const next=map(item.op.path)
        if(!next&&item.op.kind==='edit')this.rescue(item.op.path)
        item.op.path=next
        return !!next
      })
      p.files=new Map([...p.files].map(([a,b]):[string,string]=>[map(a),b]).filter(([a])=>!!a))
      this.confirmed=new Map([...this.confirmed].map(([a,b]):[string,string]=>[map(a),b]).filter(([a])=>!!a))
      p.folders=new Set([...p.folders].map(map).filter(Boolean))
      if(op.to)parents(op.to).forEach(q=>p.folders.add(q))
      p.tabs=p.tabs.map(map).filter(Boolean)
      p.folded=new Set([...p.folded].map(map).filter(Boolean))
      this.locks=new Set([...this.locks].map(map).filter(Boolean))
      const active=map(p.active)
      if(active!==p.active)p.show(active||p.tabs.at(-1)||'',map)
      else p.render()
    }
    this.rev=rev
  }
  async sync(){
    if(this.stopped||this.busy)return
    this.timer=0;this.busy=true
    const p=this.p
    const pos=this.view.state.selection.main.head
    const here={path:p.active,pos},key=JSON.stringify(here)
    const publish=this.lastHere!==key||Date.now()-this.heartbeat>5000
    const head=this.queueList[0]
    if(head)head.sent=true
    let delay=600
    try{
      const out=await api('sync',{id:this.id,client:this.client,rev:this.rev,...head,here:publish?here:undefined})
      this.online=true
      if(publish){this.lastHere=key;this.heartbeat=Date.now()}
      for(const ev of out.events)this.apply(ev)
      this.updatePeople(out.peers)
      if(this.pending||out.version>this.rev)delay=15
      else if(document.hidden)delay=1900
      else if(!out.peers.length)delay=1150
      else delay=450
    }catch(error){
      if(error.status===401||error.status===403){
        for(const q of this.queueList)if(q.op.kind==='edit')this.rescue(q.op.path)
        this.stopped=true;this.queueList=[];this.decorate();p.toast(error.message)
      }else if(error.status&&error.status<500&&error.status!==429&&head){
        this.queueList.shift()
        if(head.op.kind==='edit'){
          this.restoreFile(head.op.path)
        }else p.toast(error.message)
      }else{this.online=false;delay=2100}
    }finally{
      this.busy=false;this.status()
      this.schedule(delay)
    }
  }
}

