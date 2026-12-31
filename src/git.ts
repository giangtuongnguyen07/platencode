import {createElement,X} from 'lucide'
import type {Workspace} from './workspace'
import {language} from './project'
const el=(id:string)=>document.getElementById(id)!
const input=(id:string)=>el(id) as HTMLInputElement
type Files=Map<string,string>
function base64(p:string,data:string){
  if(language(p)==='Ảnh')return data.split(',')[1]
  const bytes=new TextEncoder().encode(data)
  let out=''
  for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(out)
}
export function gitPanel(project:Workspace){
  const panel=el('gitPanel'),dialog=el('github') as HTMLDialogElement
  let stage:Files|null=null,commit:Files|null=null,msg='',remote='',branch='main',running=false
  const log=(text:string)=>{el('gitLog').append(document.createTextNode(text+'\n'));el('gitLog').scrollTop=el('gitLog').scrollHeight}
  function toggle(on:boolean){
    panel.hidden=!on
    document.querySelector('.console')!.classList.toggle('gitMode',on)
    el('git').setAttribute('aria-pressed',String(on))
    if(on)input('command').focus()
  }
  el('git').onclick=()=>toggle(!!panel.hidden)
  log('Git · Các lệnh hỗ trợ\ngit status\ngit add .\ngit commit -m "Lời nhắn"\ngit push origin main')
  dialog.innerHTML=`<div class="heading"><h2>Đẩy lên GitHub</h2><button id="gitX" aria-label="Đóng"></button></div>
  <form id="pushForm">
  <label>Kho lưu trữ<input id="repo" required placeholder="tài-khoản/kho-mã" autocomplete="off"></label>
  <label>Nhánh đã có<input id="branch" required value="main"></label>
  <label>Nội dung commit<input id="message" maxlength="150" required></label>
  <label>Token GitHub<input id="pat" type="password" autocomplete="off" required placeholder="Quyền Contents · Read and write"></label>
  <p>Token chỉ gửi tới GitHub cho lần đẩy này. <a target="_blank" rel="noreferrer" href="https://github.com/settings/personal-access-tokens/new">Tạo token cho kho đã chọn</a></p>
  <details><summary id="countFiles"></summary><pre id="pathsGit"></pre></details>
  <p>Tệp trùng đường dẫn sẽ được cập nhật. Các tệp khác trên GitHub được giữ lại.</p>
  <div class="problem" role="alert"></div><div class="actions"><button class="primary" id="goGit">Đẩy commit</button></div>
  </form>`
  el('gitX').append(createElement(X))
  el('gitX').onclick=()=>dialog.close()
  dialog.onclose=()=>{input('pat').value=''}
  let snapshot:Files
  const problem=dialog.querySelector<HTMLElement>('.problem')!
  function show(files:Files){
    if(running||!files.size)return log('Không có tệp để đẩy hoặc đang gửi.')
    snapshot=new Map(files)
    input('repo').value=remote;input('branch').value=branch
    input('message').value=msg||'Cập nhật dự án từ Platen Studio'
    el('countFiles').textContent=snapshot.size+' tệp trong lần đẩy này'
    el('pathsGit').textContent=[...snapshot.keys()].join('\n')
    problem.textContent=''
    dialog.showModal()
  }
  el('connectGit').onclick=()=>show(project.files)
  el('shell').onsubmit=e=>{
    e.preventDefault()
    const cmd=input('command').value.trim()
    input('command').value=''
    if(!cmd)return
    if(cmd==='clear'){el('gitLog').textContent='';return}
    if(cmd==='git status'){
      log('Dự án · '+project.files.size+' tệp\n'+[...project.files.keys()].map(p=>(stage?.get(p)===project.files.get(p)?'Đã chọn  ':'         ')+p).join('\n')+(commit?'\nChờ đẩy · '+msg:''))
    }else if(/^git add (?:\.|-A)$/.test(cmd)){stage=new Map(project.files);log('Đã chọn '+stage.size+' tệp.')}
    else if(/^git commit -m (.+)/.test(cmd)){
      if(!stage)return log('Hãy chạy git add . trước.')
      msg=cmd.slice(14).replace(/^["']|["']$/g,'')
      commit=stage;stage=null;log('Sẵn sàng đẩy · '+msg)
    }else if(/^git remote (add|set-url) origin /.test(cmd)&&!cmd.includes('@')){
      remote=cmd.split(' ').at(-1)!;log('Đã đặt origin.')
    }else if(/^git push(?: -u)?(?: origin(?: [\w./-]+)?)?$/.test(cmd)){
      if(!commit)return log('Hãy thêm và commit tệp trước khi đẩy.')
      branch=cmd.match(/origin (.+)$/)?.[1]||branch
      show(commit)
    }else log('Dùng git status, git add ., git commit -m "…" hoặc git push origin main.')
  }
  el('pushForm').onsubmit=async e=>{
    e.preventDefault()
    if(running)return
    const repo=input('repo').value.trim().replace(/^https:\/\/github\.com\//,'').replace(/\/$/,'').replace(/\.git$/,'')
    const ref=input('branch').value.trim(),message=input('message').value.trim()
    if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||repo.split('/').some(x=>/^\.+$/.test(x))||!ref||ref.includes('..')||!message){
      problem.textContent='Kiểm tra tên kho, nhánh và nội dung commit.';return
    }
    const token=input('pat').value.trim()
    input('pat').value=''
    const endpoint='https://api.github.com/repos/'+repo+'/git/'
    const name=ref.split('/').map(encodeURIComponent).join('/')
    const request=async(path:string,data?:object,method=data?'POST':'GET')=>{
      const r=await fetch(endpoint+path,{method,redirect:'error',referrerPolicy:'no-referrer',headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined})
      if(!r.ok)throw Error(r.status===404?'Kiểm tra kho, nhánh và quyền truy cập. Kho cần có ít nhất một commit.':r.status===401||r.status===403?'Kiểm tra token và quyền ghi Contents.':'GitHub '+r.status+' · '+((await r.json()).message||'Chưa đẩy được.'))
      return r.json()
    }
    running=true;input('goGit').disabled=true
    problem.textContent='Đang kiểm tra nhánh…'
    try{
      const parent=(await request('ref/heads/'+name)).object.sha
      const root=(await request('commits/'+parent)).tree.sha
      const tree=[]
      for(const [path,content] of snapshot){
        const item:any={path,mode:'100644',type:'blob'}
        if(language(path)==='Ảnh')item.sha=(await request('blobs',{encoding:'base64',content:base64(path,content)})).sha
        else item.content=content
        tree.push(item)
      }
      const result=await request('trees',{base_tree:root,tree})
      if(result.sha===root)throw Error('Các tệp đã giống bản trên GitHub.')
      const created=await request('commits',{tree:result.sha,parents:[parent],message})
      await request('refs/heads/'+name,{sha:created.sha,force:false},'PATCH')
      remote=repo;branch=ref;msg='';commit=null
      log('Đã đẩy '+created.sha.slice(0,7)+' → '+repo+' / '+ref)
      dialog.close()
    }catch(err){problem.textContent=err.message;log(err.message)}
    finally{running=false;input('goGit').disabled=false}
  }
  return ()=>toggle(false)
}

