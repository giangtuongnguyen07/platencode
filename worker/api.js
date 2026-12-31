import {ChangeSet,Text} from '@codemirror/state'
const encoder=new TextEncoder()
const uuid=()=>crypto.randomUUID()
const bytes=x=>encoder.encode(x).length
const bad=(msg,status=400)=>{throw Object.assign(new Error(msg),{status})}
const clean=(x,max=60)=>{
  if(typeof x!=='string'||!x.trim()||x.trim().length>max||/[\x00-\x1f]/.test(x))bad('Kiểm tra lại tên đã nhập.')
  return x.trim()
}
const valid=p=>typeof p==='string'&&p.length<=240&&p.split('/').every(s=>s&&s===s.trim()&&!/[<>:"|?*\\\x00-\x1f]|\.$/.test(s)&&!/^(__proto__|constructor|prototype|\.git|con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s))
const sub=(s,p)=>s===p||s.startsWith(p+'/')
const norm=s=>s.replace(/\r\n?/g,'\n')
function check(body){
  const all=new Set()
  if(body.files.length+body.folders.length>450)bad('Tối đa 450 tệp và thư mục.')
  for(const p of [...body.folders,...body.files.map(f=>f[0])]){
    if(!valid(p)||all.has(p))bad('Tên tệp không hợp lệ hoặc đã có người tạo tên này.')
    all.add(p)
  }
  const dirs=new Set(body.folders)
  for(const p of all)if(p.includes('/')&&!dirs.has(p.slice(0,p.lastIndexOf('/'))))bad('Thư mục đã thay đổi.')
  const raw=JSON.stringify(body)
  if(bytes(raw)>1500000)bad('Dự án vượt giới hạn 1,5 MB. Hãy chia thành dự án nhỏ hơn.')
  return raw
}
function add(body,files,folders){
  if(!Array.isArray(files)||!Array.isArray(folders))bad('Thiếu danh sách tệp.')
  for(const item of files){
    if(!Array.isArray(item)||typeof item[1]!=='string')bad('Tệp không hợp lệ.')
    body.files.push([item[0],norm(item[1])])
  }
  body.folders.push(...folders)
}
function apply(body,op,owner){
  const {kind,path}=op
  if(kind==='add'){add(body,op.files,op.folders);return}
  if(!valid(path))bad('Đường dẫn không hợp lệ.')
  const file=body.files.find(f=>f[0]===path)
  if(!file&&!body.folders.includes(path))bad('Tệp đã được di chuyển hoặc xóa.',409)
  if(!owner&&body.locks.some(p=>sub(p,path)))bad('Trưởng nhóm đã khóa tệp này.',423)
  if(kind==='lock'&&file){
    if(!owner)bad('Chỉ trưởng nhóm có thể khóa tệp.',403)
    body.locks=body.locks.filter(p=>p!==path)
    if(op.locked)body.locks.push(path)
  }else if(kind==='edit'&&file){
    try{
      const patch=ChangeSet.fromJSON(op.changes)
      if(patch.newLength>1500000||patch.length!==file[1].length)throw Error()
      file[1]=patch.apply(Text.of(file[1].split('\n'))).toString()
    }catch{bad('Phiên bản tệp chưa khớp. Hãy tải lại dự án.',409)}
  }else if(kind==='move'||kind==='remove'){
    const next=op.to
    if(kind==='move'&&(!valid(next)||sub(next,path)))bad('Đường dẫn mới không hợp lệ.')
    const mapped=p=>!sub(p,path)?p:kind==='move'?next+p.slice(path.length):''
    body.files=body.files.map(([p,s])=>[mapped(p),s]).filter(f=>f[0])
    body.folders=body.folders.map(mapped).filter(Boolean)
    body.locks=body.locks.map(mapped).filter(Boolean)
    if(kind==='move'){
      const parts=next.split('/')
      parts.pop()
      while(parts.length){
        if(!body.folders.includes(parts.join('/')))body.folders.push(parts.join('/'))
        parts.pop()
      }
    }
  }else bad('Thao tác không hợp lệ.')
}
export async function handle(request,db,uid,mode='sites'){
  const json=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
  const stmt=(s,...p)=>db.prepare(s).bind(...p)
  const one=(s,...p)=>stmt(s,...p).first()
  const many=async(s,...p)=>(await stmt(s,...p).all()).results
  const now=Date.now()
  try{
    if(request.method!=='POST'||request.headers.get('x-platen')!=='1')bad('Yêu cầu không hợp lệ.',403)
    const raw=await request.text()
    if(bytes(raw)>1700000)bad('Yêu cầu quá lớn.',413)
    let d
    try{d=JSON.parse(raw)}catch{bad('Dữ liệu không đúng định dạng.')}
    const {action,id}=d
    if(!uid&&action==='me')return json({mode,signed:false})
    if(!uid)bad('Hãy đăng nhập để làm việc nhóm.',401)
    if(action==='profile'){
      const name=clean(d.name,32)
      const avatar=d.avatar||''
      if(typeof avatar!=='string'||avatar.length>60000||avatar&&!/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/=]+$/.test(avatar))bad('Ảnh đại diện không hợp lệ.')
      await stmt('INSERT INTO profiles (id,name,avatar,updated) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,avatar=excluded.avatar,updated=excluded.updated',uid,name,avatar,now).run()
      return json({id:uid,name,avatar})
    }
    const profile=await one(action==='me'?'SELECT id,name,avatar FROM profiles WHERE id=?':'SELECT id FROM profiles WHERE id=?',uid)
    if(action==='me'){
      const rooms=profile?await many('SELECT p.id,p.title,p.owner FROM projects p JOIN members m ON m.project=p.id WHERE m.uid=? ORDER BY p.modified DESC',uid):[]
      return json({mode,signed:true,profile,rooms})
    }
    if(!profile)bad('Hãy tạo hồ sơ Platen trước.',403)
    if(action==='create'){
      const key=uuid(),title=clean(d.title),body={files:[],folders:[],locks:[]}
      add(body,d.files,d.folders)
      const qty=await one('SELECT COUNT(*) AS n FROM projects WHERE owner=?',uid)
      if(qty.n>=50)bad('Bạn đã tạo 50 dự án.')
      await db.batch([stmt('INSERT INTO projects (id,title,owner,invite,body,stamp,modified) VALUES (?,?,?,?,?,?,?)',key,title,uid,uuid(),check(body),uuid(),now),stmt('INSERT INTO members VALUES (?,?,?)',key,uid,now)])
      return json({id:key})
    }
    if(action==='join'){
      const invite=clean(d.invite)
      await stmt('INSERT OR IGNORE INTO members(project,uid,joined) SELECT id,?,? FROM projects WHERE invite=?',uid,now,invite).run()
      const joined=await one('SELECT id FROM projects WHERE invite=?',invite)
      if(!joined)bad('Lời mời không hợp lệ hoặc đã được thay mới.',404)
      return json(joined)
    }
    if(typeof id!=='string')bad('Thiếu dự án.')
    const room=await one('SELECT p.id,p.title,p.owner,p.rev FROM projects p JOIN members m ON p.id=m.project WHERE p.id=? AND m.uid=?',id,uid)
    if(!room)bad('Bạn cần lời mời để mở dự án này.',403)
    const owner=room.owner===uid
    const members=()=>many('SELECT u.id,u.name,u.avatar FROM members m JOIN profiles u ON m.uid=u.id WHERE m.project=? ORDER BY m.joined,u.id',id)
    if(action==='open'){
      const snap=await one('SELECT body,rev FROM projects WHERE id=?',id)
      return json({...room,rev:snap.rev,...JSON.parse(snap.body),members:await members()})
    }
    if(action==='invite'){
      if(!owner)bad('Chỉ trưởng nhóm có thể tạo lời mời.',403)
      if(d.rotate)await stmt('UPDATE projects SET invite=? WHERE id=?',uuid(),id).run()
      return json(await one('SELECT invite FROM projects WHERE id=?',id))
    }
    if(action==='kick'){
      if(!owner||d.user===uid)bad('Không thể xóa thành viên.',403)
      await db.batch([stmt('DELETE FROM members WHERE project=? AND uid=?',id,d.user),stmt('DELETE FROM presence WHERE project=? AND uid=?',id,d.user),stmt('UPDATE projects SET invite=? WHERE id=?',uuid(),id)])
      return json({ok:true})
    }
    if(action==='members')return json(await members())
    if(action==='history')return json((await many('SELECT e.rev,e.created,u.name,e.payload FROM edits e JOIN profiles u ON e.uid=u.id WHERE e.project=? ORDER BY e.rev DESC LIMIT 30',id)).map(({payload,...r})=>{
      const op=JSON.parse(payload)
      return {...r,kind:op.kind,path:op.path||op.files?.[0]?.[0]||op.folders?.[0],to:op.to,locked:op.locked}
    }))
    const client=clean(d.client,48)
    if(action==='bye'){
      await stmt('DELETE FROM presence WHERE project=? AND uid=? AND client=?',id,uid,client).run()
      return json({ok:true})
    }
    if(action!=='sync'||!Number.isSafeInteger(d.rev)||d.rev<0||d.rev>room.rev)bad('Phiên đồng bộ không hợp lệ.')
    let version=room.rev
    if(d.op&&d.rev===version){
      const token=uid+':'+clean(d.token,48)
      const snap=await one('SELECT body,rev FROM projects WHERE id=?',id)
      if(snap.rev===version){
        const body=JSON.parse(snap.body)
        apply(body,d.op,owner)
        const result=await db.batch([
          stmt('UPDATE projects SET body=?,rev=rev+1,stamp=?,modified=? WHERE id=? AND rev=? AND EXISTS(SELECT 1 FROM members WHERE project=? AND uid=?) AND NOT EXISTS(SELECT 1 FROM edits WHERE project=? AND stamp=?)',check(body),token,now,id,version,id,uid,id,token),
          stmt('INSERT OR IGNORE INTO edits(project,rev,uid,stamp,payload,created) SELECT id,rev,?,stamp,?,? FROM projects WHERE id=? AND rev=? AND stamp=?',uid,JSON.stringify(d.op),now,id,version+1,token)
        ])
        if(result[0].meta.changes)version++
        else version=(await one('SELECT rev FROM projects WHERE id=?',id)).rev
      }else version=snap.rev
    }
    if(d.here){
      const {path,pos}=d.here
      await stmt('INSERT INTO presence VALUES (?,?,?,?,?,?) ON CONFLICT(project,uid,client) DO UPDATE SET path=excluded.path,pos=excluded.pos,seen=excluded.seen',id,uid,client,valid(path)?path:'',Number.isInteger(pos)?Math.max(0,pos):0,now).run()
      if(Math.random()<.04)await stmt('DELETE FROM presence WHERE project=? AND seen<?',id,now-60000).run()
    }
    const rows=version===d.rev?[]:await many('SELECT rev,stamp,uid,payload FROM edits WHERE project=? AND rev>? AND rev<=? ORDER BY rev LIMIT 64',id,d.rev,version)
    const peers=await many('SELECT a.uid,a.path,a.pos,a.client,u.name,u.updated FROM presence a JOIN profiles u ON a.uid=u.id JOIN members m ON m.uid=a.uid AND m.project=a.project WHERE a.project=? AND a.seen>? AND a.client<>? ORDER BY a.seen DESC',id,now-15500,client)
    return json({version,events:rows.map(({payload,...rest})=>({...rest,op:JSON.parse(payload)})),peers})
  }catch(e){
    if(!e.status)console.error('Platen storage error',e.name)
    return json({error:e.status?e.message:'Không lưu được thay đổi. Đang thử lại.'},e.status||500)
  }
}

