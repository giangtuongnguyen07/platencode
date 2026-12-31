import {handle} from './api.js'
import html from '../dist/client/index.html'
export default {
  async fetch(request,env){
    const {pathname}=new URL(request.url)
    if(pathname==='/api'){
      const uid=request.headers.get('oai-authenticated-user-id')
      const email=request.headers.get('oai-authenticated-user-email')
      return handle(request,env.DB,uid&&email?uid:null)
    }
    if(!['/','/index.html'].includes(pathname))return new Response('Not found',{status:404})
    return new Response(html,{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-cache','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}})
  }
}

