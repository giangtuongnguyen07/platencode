import {createElement,UsersRound,Plus,Copy,LogOut,X,Clock3,ChevronRight,FolderCode,UserRound,RotateCcw,Camera,Check,ArrowLeft,Trash2,Link2,Download,HardDrive} from 'lucide'
import type {Workspace} from './workspace'
import type {EditorView} from '@codemirror/view'
import {avatar,api,Room} from './sync'
import {base,parents,language} from './project'
export {liveExtensions,remoteChange,readAccess} from './sync'
const $=(id:string)=>document.getElementById(id)!
const input=(id:string)=>$(id) as HTMLInputElement
const hub=$('hub') as HTMLDialogElement
const menu=$('team')
const address=new URL(location.href)
const roomId=address.searchParams.get('room')
const invite=address.hash.match(/^#invite=([\w-]{36})$/)?.[1]
const host='https://platen-studio-live.utc2-6475.chatgpt.site/'
function element(tag:string,cls:string,text=''){
  const el=document.createElement(tag);el.className=cls;el.textContent=text
  return el
}
function action(label:string,fn:()=>any,icon?:any,cls='option'){
  const b=document.createElement('button')
  b.type='button';b.className=cls;b.title=label
  b.setAttribute('aria-label',label)
  if(icon)b.append(createElement(icon))
  if(cls!=='icon')b.append(element('span','',label))
  b.onclick=()=>guard(fn)
  return b
}
function problem(e:any){
  const msg=e?.message||String(e)
  if(hub.open)hub.querySelector<HTMLElement>('.problem')!.textContent=msg
  else $('team').title=msg
}
async function guard(fn:()=>any){
  try{await fn()}catch(e){problem(e)}
}
function panel(title:string,back?:()=>any){
  hub.replaceChildren()
  const head=element('div','heading')
  if(back)head.append(action('Quay lại',back,ArrowLeft,'icon'))
  head.append(element('h2','',title),action('Đóng',()=>hub.close(),X,'icon'))
  const content=element('div','hubBody')
  hub.append(head,content,element('div','problem'))
  if(!hub.open)hub.showModal()
  return content
}
async function readImage(file:File){
  if(!file||!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)||file.size>10000000)throw Error('Chọn ảnh JPG, PNG, GIF hoặc WebP tối đa 10 MB.')
  const img=await createImageBitmap(file)
  const side=Math.min(img.width,img.height)
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=192
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#25282a';ctx.fillRect(0,0,192,192)
  ctx.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,192,192)
  img.close()
  return canvas.toDataURL('image/jpeg',.84)
}
export function initTeam(p:Workspace,view:EditorView,prepare:()=>void){
  let state:any={},room:Room|null=null
  const guest=location.protocol==='file:'
  let pending=invite||sessionStorage.getItem('platen.join')||''
  if(invite){
    sessionStorage.setItem('platen.join',invite)
    history.replaceState(null,'',location.pathname+location.search)
  }
  const saveAndGo=(url:string)=>{
    if(room?.pending)throw Error('Hãy chờ đồng bộ xong rồi chuyển dự án.')
    location.assign(url)
  }
  const refresh=async()=>{
    state=await api('me')
    if(state.profile){
      const account=$('profile')
      account.replaceChildren(avatar(state.profile,room?.color(state.profile.id)))
      account.title=state.profile.name+' · Tài khoản'
    }
  }
  const forgetInvite=()=>{sessionStorage.removeItem('platen.join');pending=''}
  const enter=async(id:string)=>{
    if(room?.pending)throw Error('Dự án còn thay đổi đang lưu.')
    if(room){saveAndGo('/?room='+encodeURIComponent(id));return}
    const data=await api('open',{id})
    if(room)return
    prepare()
    if(hub.open)hub.close()
    history.replaceState(null,'','/?room='+encodeURIComponent(id)+(address.searchParams.has('file')?'&file='+encodeURIComponent(address.searchParams.get('file')!):''))
    room=new Room(p,view,state.profile,data)
    room.start()
    menu.querySelector('span')!.textContent='Nhóm'
    $('profile').replaceChildren(avatar(state.profile,room.color(state.profile.id)))
  }
  const join=async(code:string)=>{
    const key=code.trim().split('#invite=').at(-1)
    const data=await api('join',{invite:key})
    forgetInvite();await enter(data.id)
  }
  function auth(reason=''){
    const body=panel('Tài khoản Platen')
    if(guest){
      body.append(element('p','','Đăng nhập và làm việc nhóm trên bản trực tuyến. Bạn có thể tải dự án ZIP ở đây rồi mở thư mục đã giải nén trên web.'))
      const a=document.createElement('a')
      a.className='primary';a.textContent='Mở Platen Studio';a.href=host;a.target='_blank';a.rel='noreferrer'
      body.append(a);return
    }
    body.append(element('p','',reason||'Bạn có thể viết và chạy mã ngay. Đăng nhập để chia sẻ dự án hoặc làm cùng nhóm.'))
    if(state.mode==='local'){
      body.insertAdjacentHTML('beforeend',`<form id="loginForm"><label>Tên đăng nhập<input id="username" required minlength="3" maxlength="32" autocomplete="username"></label>
      <label>Mật khẩu<input id="password" required type="password" minlength="8" autocomplete="current-password" placeholder="Từ 8 ký tự"></label>
      <div class="actions"><button value="login" class="primary">Đăng nhập</button><button value="register">Đăng ký</button></div></form>`)
      $('loginForm').onsubmit=e=>{
        e.preventDefault()
        guard(async()=>{
          const action=(e.submitter as HTMLButtonElement)?.value||'login'
          await api(action,{username:input('username').value,password:input('password').value})
          await refresh()
          if(!state.profile)profile()
          else if(roomId&&!room)await enter(roomId)
          else projects()
        })
      }
      input('username').focus()
    }else{
      const a=document.createElement('a')
      a.href='/signin-with-chatgpt?return_to='+encodeURIComponent('/?'+(roomId?'room='+encodeURIComponent(roomId)+'&':'')+'account=1')
      a.target='_top';a.className='primary';a.textContent='Tiếp tục với ChatGPT'
      body.append(a,element('p','mini','Lần đầu đăng nhập, hãy chọn tên hiển thị và ảnh để tạo tài khoản Platen Studio.'))
    }
    body.append(action('Tiếp tục làm khách',()=>{forgetInvite();hub.close()}))
  }
  function profile(){
    if(!state.signed)return auth()
    const current=state.profile
    const body=panel(current?'Tài khoản':'Tạo tài khoản Platen')
    body.innerHTML=`<form id="profileForm"><div class="photoRow"><button type="button" id="photo" aria-label="Chọn ảnh đại diện"></button>
      <div><button type="button" id="choosePhoto">Chọn ảnh từ máy</button><button type="button" id="removePhoto">Gỡ ảnh</button></div></div>
      <input type="file" hidden id="avatarInput" accept="image/png,image/jpeg,image/webp,image/gif">
      <label>Tên hiển thị<input id="nickname" autocomplete="nickname" maxlength="32" required placeholder="Tên của bạn trong dự án"></label>
      <p>Tên và ảnh của bạn sẽ hiện với thành viên cùng dự án.</p>
      <button class="primary" id="saveProfile">${current?'Lưu thay đổi':'Tạo tài khoản'}</button></form>`
    let image=current?.avatar||''
    input('nickname').value=current?.name||''
    const preview=()=>{
      $('photo').replaceChildren(avatar({name:input('nickname').value,id:'',avatar:image}))
      $('removePhoto').hidden=!image
    }
    preview()
    $('choosePhoto').prepend(createElement(Camera))
    $('choosePhoto').onclick=$('photo').onclick=()=>input('avatarInput').click()
    $('removePhoto').onclick=()=>{image='';preview()}
    input('nickname').oninput=preview
    input('avatarInput').onchange=()=>{
      const file=input('avatarInput').files?.[0]
      if(!file)return
      input('avatarInput').value=''
      input('saveProfile').disabled=true
      guard(async()=>{try{image=await readImage(file);preview()}finally{input('saveProfile').disabled=false}})
    }
    $('profileForm').onsubmit=e=>{
      e.preventDefault()
      const name=input('nickname').value
      guard(async()=>{
        await api('profile',{name,avatar:image})
        await refresh()
        if(room)room.me=state.profile
        if(roomId&&!room&&!pending)await enter(roomId)
        else if(!current||pending)projects()
        else{hub.close();p.toast('Đã lưu hồ sơ')}
      })
    }
    if(current)body.append(action('Dự án của tôi',projects,FolderCode))
    if(state.mode==='local')body.append(action('Đăng xuất',async()=>{
      if(room?.pending)throw Error('Hãy chờ đồng bộ xong.')
      await api('logout');forgetInvite();location.assign('/')
    },LogOut))
    else{
      const out=document.createElement('a')
      out.href='/signout-with-chatgpt?return_to=/';out.target='_top';out.className='option';out.textContent='Đăng xuất'
      out.prepend(createElement(LogOut));body.append(out)
    }
  }
  function createRoom(){
    const body=panel('Tạo dự án chung',projects)
    body.innerHTML=`<form id="createRoom">
    <label>Tên dự án<input id="roomTitle" placeholder="Ví dụ Bài tập nhóm" maxlength="60" required></label>
    <fieldset><legend>Nội dung ban đầu</legend>
    <label><input type="radio" name="source" value="all" checked> Bản sao cả dự án (${p.files.size} tệp)</label>
    <label><input type="radio" name="source" value="one" ${p.active?'':'disabled'}> Chỉ tệp đang mở</label>
    <label><input type="radio" name="source" value="empty"> Thư mục trống</label></fieldset>
    <p>Bạn là trưởng nhóm. Chỉ người có lời mời mới có thể tham gia.</p>
    <button class="primary" id="createNow">Tạo dự án</button></form>`
    input('roomTitle').focus()
    $('createRoom').onsubmit=e=>{
      e.preventDefault()
      const src=String(new FormData(e.target as HTMLFormElement).get('source'))
      guard(async()=>{
        input('createNow').disabled=true
        try{
          const files=src==='all'?[...p.files]:src==='one'?[[p.active,p.files.get(p.active)]]:[]
          const folders=src==='all'?[...p.folders]:src==='one'?parents(p.active):[]
          const {id}=await api('create',{title:input('roomTitle').value,files,folders})
          await enter(id)
          if(room?.id===id)await group()
        }finally{if($('createNow'))input('createNow').disabled=false}
      })
    }
  }
  async function projects(){
    if(guest)return auth()
    if(!state.signed)return auth()
    if(!state.profile)return profile()
    const body=panel('Dự án của tôi',room?group:undefined)
    if(pending){
      const offer=element('div','offer')
      offer.append(element('p','','Bạn nhận được lời mời tham gia dự án.'),action('Tham gia ngay',()=>join(pending),UsersRound,'primary'),action('Bỏ qua',()=>{forgetInvite();projects()}))
      body.append(offer)
    }
    if(room)body.append(action('Về dự án cá nhân',()=>saveAndGo('/'),HardDrive))
    body.append(action('Tạo dự án chung',createRoom,Plus,'primary'))
    const form=document.createElement('form')
    form.id='joinRoom'
    form.innerHTML='<input aria-label="Liên kết mời" id="inviteCode" placeholder="Dán liên kết hoặc mã mời" required><button>Tham gia</button>'
    form.onsubmit=e=>{e.preventDefault();guard(()=>join(input('inviteCode').value))}
    body.append(form)
    await refresh()
    if(!state.rooms.length)body.append(element('p','','Bạn chưa tham gia dự án chung nào.'))
    for(const r of state.rooms){
      const row=action(r.title,()=>enter(r.id),FolderCode)
      row.append(element('small','',r.owner===state.profile.id?'Trưởng nhóm':'Thành viên'),createElement(ChevronRight))
      body.append(row)
    }
  }
  async function historyView(){
    const body=panel('Hoạt động gần đây',group)
    const titles={edit:'đã sửa',add:'đã thêm',move:'đã di chuyển',remove:'đã xóa',lock:'đã khóa'}
    const list=await api('history',{id:room!.id})
    if(!list.length)body.append(element('p','','Chưa có thay đổi.'))
    for(const r of list){
      const row=element('div','activity')
      const verb=r.kind==='lock'&&!r.locked?'đã mở khóa':titles[r.kind]
      row.append(element('span','',r.name+' '+verb+' '+(r.path||'')+(r.to?' → '+r.to:'')),element('small','','#'+r.rev+' · '+new Date(r.created).toLocaleString('vi-VN')))
      body.append(row)
    }
  }
  async function group(){
    if(!room)return projects()
    const r=room
    const body=panel(r.data.title)
    body.append(element('p','',r.owner?'Bạn là trưởng nhóm. Dùng biểu tượng khóa cạnh tên tệp để quản lý quyền sửa.':'Bạn có thể xem và sao chép nội dung tệp đã khóa.'))
    for(const k of Object.keys(sessionStorage))if(k.startsWith('rescue.'+r.id+'.')){
      const name=base(k.slice(('rescue.'+r.id+'.').length))
      body.append(action('Tải bản khôi phục '+name,()=>p.download(name,sessionStorage.getItem(k)!),Download))
    }
    if(r.owner){
      const offer=element('div','offer')
      offer.innerHTML='<label>Liên kết mời<input id="inviteLink" readonly></label>'
      const show=async(rotate=false)=>{
        const {invite}=await api('invite',{id:r.id,rotate})
        offer.querySelector('input')!.value=location.origin+'/#invite='+invite
      }
      const copy=action('Sao chép lời mời',async()=>{
        const field=offer.querySelector('input')!
        if(!field.value)return
        field.select()
        try{await navigator.clipboard.writeText(field.value)}catch{if(!document.execCommand('copy'))throw Error('Nhấn Ctrl + C để sao chép.')}
        copy.replaceChildren(createElement(Check),'Đã sao chép')
      },Copy,'primary')
      const tools=element('div','actions')
      tools.append(copy,action('Đổi liên kết',async()=>{
        if(confirm('Vô hiệu hóa liên kết cũ và tạo lời mời mới?')){await show(true);copy.replaceChildren(createElement(Copy),'Sao chép lời mời')}
      },RotateCcw,'icon'))
      offer.append(tools);body.append(offer);await show()
    }
    r.members=await api('members',{id:r.id})
    body.append(element('h3','','Thành viên · '+r.members.length))
    for(const person of r.members){
      const row=element('div','person')
      const isMe=person.id===state.profile.id
      const active=r.peers.find(peer=>peer.uid===person.id)
      const label=element('div','')
      label.append(element('span','',person.name+(isMe?' (bạn)':'')),element('small','',isMe?p.active||'Đang trực tuyến':active?active.path||'Đang trực tuyến':'Ngoại tuyến'))
      row.append(avatar(person,r.color(person.id)),label)
      if(person.id===r.data.owner)row.append(element('small','','Trưởng nhóm'))
      else if(r.owner)row.append(action('Xóa thành viên',async()=>{
        if(confirm('Xóa '+person.name+' khỏi nhóm và đổi liên kết mời?')){
          await api('kick',{id:r.id,user:person.id});await group()
        }
      },Trash2,'icon'))
      body.append(row)
    }
    body.append(action('Lịch sử thay đổi',historyView,Clock3),action('Chuyển dự án',projects,FolderCode),action('Về dự án cá nhân',()=>saveAndGo('/'),HardDrive))
  }
  const ready=guest?Promise.resolve():refresh()
  async function connect(){
    if(!guest&&!state.mode)await ready.catch(refresh)
  }
  menu.onclick=$('roomBar').onclick=()=>guard(async()=>{await connect();await group()})
  $('profile').onclick=()=>guard(async()=>{await connect();profile()})
  if(guest)return
  ready.then(async()=>{
    if(pending||roomId||address.searchParams.has('account')){
      if(!state.signed)return auth('Đăng nhập để tham gia dự án được mời.')
      if(!state.profile)return profile()
      if(pending)return projects()
      if(roomId)return enter(roomId)
      return projects()
    }
  }).catch(e=>{
    if(roomId||pending){panel('Dự án nhóm').append(action('Về dự án cá nhân',()=>saveAndGo('/'),HardDrive));problem(e)}
    else menu.title='Kết nối lại máy chủ để chia sẻ'
  })
}

