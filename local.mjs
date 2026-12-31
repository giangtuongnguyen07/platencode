import {createServer} from 'node:http'
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {randomUUID,randomBytes,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {handle} from './worker/api.js'
const hash=promisify(scrypt)
fs.mkdirSync('.local',{recursive:true})
const sql=new DatabaseSync('.local/platen.sqlite')
sql.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON')
if(!sql.prepare('PRAGMA user_version').get().user_version){
  sql.exec('BEGIN')
  sql.exec(fs.readFileSync('drizzle/0000_platen.sql','utf8'))
  sql.exec('CREATE TABLE accounts (username TEXT PRIMARY KEY, uid TEXT, salt TEXT, digest BLOB); CREATE TABLE sessions (token TEXT PRIMARY KEY, uid TEXT, expires INTEGER); PRAGMA user_version=1; COMMIT')
}
const db={
  prepare(query){
    const statement=sql.prepare(query)
    return {bind(...args){return {
      first:()=>statement.get(...args)||null, all:()=>({results:statement.all(...args)}),run:()=>({meta:statement.run(...args)})
    }}}
  },
  batch(items){
    sql.exec('BEGIN IMMEDIATE')
    try{const out=items.map(item=>item.run());sql.exec('COMMIT');return out}
    catch(e){sql.exec('ROLLBACK');throw e}
  }
}
const cookie=(id)=>'platen_session='+id+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(id?'604800':'0')
const failures=new Map()
const server=createServer(async(req,res)=>{
  const send=(obj,status=200,token)=>{
    res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',...(token===undefined?{}:{'Set-Cookie':cookie(token)})})
    res.end(JSON.stringify(obj))
  }
  try{
    const url=new URL(req.url,'http://localhost')
    if(url.pathname!=='/api'){
      if(url.pathname!=='/'&&url.pathname!=='/index.html'){res.writeHead(404);res.end();return}
      res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Referrer-Policy':'no-referrer','Cache-Control':'no-store'})
      res.end(fs.readFileSync('index.html'));return
    }
    if(req.method!=='POST'||req.headers['x-platen']!=='1'||(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host))return send({error:'Sai nguồn yêu cầu.'},403)
    const token=req.headers.cookie?.match(/(?:^|; )platen_session=([a-f0-9]+)/)?.[1]||''
    let bytes=0,parts=[]
    for await(const buf of req){bytes+=buf.length;if(bytes>1700000)return send({error:'Dữ liệu quá lớn.'},413);parts.push(buf)}
    const body=Buffer.concat(parts).toString()
    const d=JSON.parse(body)
    if(d.action==='logout'){
      sql.prepare('DELETE FROM sessions WHERE token=?').run(token)
      return send({},200,'')
    }
    if(['register','login'].includes(d.action)){
      const username=String(d.username).trim().toLowerCase()
      const ip=req.socket.remoteAddress
      const recent=(failures.get(ip)||[]).filter(t=>Date.now()-t<60000)
      if(recent.length>=15)return send({error:'Hãy đợi một phút để thử lại.'},429)
      recent.push(Date.now());failures.set(ip,recent)
      if(!/^[a-z0-9_.-]{3,32}$/.test(username)||typeof d.password!=='string'||d.password.length<8||d.password.length>150)return send({error:'Tên đăng nhập 3–32 ký tự. Mật khẩu từ 8 đến 150 ký tự.'},400)
      const existing=sql.prepare('SELECT * FROM accounts WHERE username=?').get(username)
      const salt=existing?.salt||randomBytes(24).toString('hex')
      const digest=await hash(d.password,salt,64)
      const uid=existing?.uid||randomUUID()
      if(d.action==='register'){
        if(existing||!sql.prepare('INSERT OR IGNORE INTO accounts VALUES(?,?,?,?)').run(username,uid,salt,digest).changes)return send({error:'Tên đăng nhập đã có người dùng.'},409)
      }else if(!existing||!timingSafeEqual(existing.digest,digest))return send({error:'Sai tài khoản hoặc mật khẩu.'},401)
      const key=randomBytes(32).toString('hex')
      sql.prepare('DELETE FROM sessions WHERE expires<? OR token=?').run(Date.now(),token)
      sql.prepare('INSERT INTO sessions VALUES(?,?,?)').run(key,uid,Date.now()+604800000)
      return send({},200,key)
    }
    const user=sql.prepare('SELECT uid FROM sessions WHERE token=? AND expires>?').get(token,Date.now())
    const result=await handle(new Request('http://localhost/api',{method:'POST',headers:{'x-platen':'1'},body}),db,user?.uid,'local')
    send(await result.json(),result.status)
  }catch(e){console.error(e.name);send({error:'Không xử lý được yêu cầu.'},400)}
})
const port=Number(process.env.PORT)||4296
server.listen(port,'127.0.0.1',()=>console.log('Platen Studio http://127.0.0.1:'+port))

