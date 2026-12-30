export type SymbolInfo={
  name:string
  value:string
  args?:string
  access?:string
  kind?:string
  static?:boolean
}
export const normalize=(s:string)=>s.replace(/\b(const|volatile|class|struct|typename|enum|union)\b|&/g,'').replace(/\s+/g,' ').replace(/\s*([<>,:*])\s*/g,'$1').trim()
export const bare=(s:string)=>normalize(s).replace(/\*+$/,'').replace(/^std::/,'')
export function splitType(type:string){
  const t=bare(type)
  const i=t.indexOf('<')
  if(i<0)return {name:t,args:[] as string[]}
  const args:string[]=[]
  let depth=0,start=i+1
  for(let j=start;j<t.length;j++){
    if(t[j]==='<' )depth++
    else if(t[j]==='>'&&depth>0)depth--
    else if(!depth&&(t[j]===','||t[j]==='>')){
      args.push(t.slice(start,j));start=j+1
      if(t[j]==='>')break
    }
  }
  return {name:t.slice(0,i),args}
}
export function itemType(type:string,range=false){
  const {name,args}=splitType(type)
  if(/^(?:unordered_)?(?:multi)?map$/.test(name))return range?'pair<'+args.slice(0,2).join(',')+'>':args[1]
  if(name==='string'||name==='string_view')return 'char'
  if(type.endsWith('*')&&!range)return type.slice(0,-1)
  return args[0]||''
}
export function pointed(type:string){
  const t=normalize(type)
  if(t.endsWith('*'))return t.slice(0,-1)
  if(/::(?:const_)?(?:reverse_)?iterator$/.test(t))return itemType(t.replace(/::\w+$/,''),true)
  const {name,args}=splitType(t)
  if(['shared_ptr','unique_ptr','optional','iterator'].includes(name))return args[0]||''
  return t
}
const groups={
  variable:'cin cout cerr clog endl flush left right fixed hex dec boolalpha npos nullopt',
  type:'string string_view wstring vector pair tuple array list deque forward_list map set multimap multiset unordered_map unordered_set priority_queue queue stack optional variant bitset shared_ptr unique_ptr weak_ptr size_t ifstream ofstream fstream stringstream istringstream ostringstream exception runtime_error function greater less numeric_limits',
  function:'sort stable_sort max min swap getline printf scanf lower_bound upper_bound equal_range binary_search reverse find find_if count count_if accumulate iota fill copy transform for_each remove remove_if unique distance begin end make_pair make_tuple make_unique make_shared move forward get abs sqrt pow round floor ceil sin cos log exp max_element min_element gcd lcm next_permutation prev_permutation to_string stoi stol stoll stod setprecision setw tie ios_base exit',
  namespace:'chrono filesystem ranges numbers'
}
export const standard:SymbolInfo[]=Object.entries(groups).flatMap(([type,values])=>values.split(' ').map(name=>({name,value:'std',kind:type})))
export function library(type:string):SymbolInfo[]{
  const {name,args}=splitType(type)
  const result:SymbolInfo[]=[]
  const field=(name:string,value:string)=>result.push({name,value})
  function methods(names:string,value='',arg=''){
    for(const name of names.split(' '))result.push({name,value,args:'('+arg+')'})
  }
  const elem=itemType(type,true)
  const sequence=['vector','deque','list','array','string','string_view','span','forward_list'].includes(name)
  const assoc=/^(?:unordered_)?(?:multi)?(?:map|set)$/.test(name)
  if(name==='pair'){
    field('first',args[0]||'T1');field('second',args[1]||'T2')
  }
  if(sequence||assoc||['queue','stack','priority_queue','bitset'].includes(name)){
    methods('size','size_t')
    if(name!=='bitset')methods('empty','bool')
    methods('swap','void','other')
  }
  if(sequence||assoc){
    methods('begin end cbegin cend','iterator<'+elem+'>')
    if(!name.startsWith('unordered_'))methods('rbegin rend crbegin crend','iterator<'+elem+'>')
    if(!['span','string_view','array'].includes(name)){
      methods('clear','void')
      methods('insert erase','iterator<'+elem+'>','…')
    }
    methods('max_size','size_t')
  }
  if(sequence){
    methods('front back',elem)
    if(!['list','forward_list'].includes(name)){methods('data',elem+'*');methods('at',elem,'index')}
    if(['vector','string','deque','list'].includes(name)){
      methods('push_back','void','value');methods('pop_back','void')
      methods('assign resize','void','…')
      if(name!=='string')methods('emplace emplace_back','','…')
    }
    if(['vector','string'].includes(name)){methods('capacity','size_t');methods('reserve','void','n');methods('shrink_to_fit','void')}
    if(['list','deque','forward_list'].includes(name)){
      methods('push_front emplace_front','void','value');methods('pop_front','void')
    }
    if(['list','forward_list'].includes(name))methods('sort reverse unique','void')
    if(name==='array')methods('fill','void','value')
  }
  if(['string','string_view'].includes(name)){
    methods('length','size_t');methods('substr',name,'pos, count')
    methods('find rfind find_first_of find_first_not_of find_last_of find_last_not_of','size_t','str')
    methods('compare','int','str');methods('starts_with ends_with contains','bool','str')
    if(name==='string'){methods('c_str','const char*');methods('append replace','string','…')}
  }
  if(assoc){
    methods('find','iterator<'+elem+'>','key')
    methods('count','size_t','key');methods('contains','bool','key');methods('emplace','','…')
    if(!name.startsWith('unordered_'))methods('lower_bound upper_bound','iterator<'+elem+'>','key')
    if(name==='map'||name==='unordered_map')methods('at',args[1],'key')
  }
  if(['stack','queue','priority_queue'].includes(name)){
    methods(name==='queue'?'front back':'top',elem);methods('push emplace','void','value');methods('pop','void')
  }
  if(['unique_ptr','shared_ptr','weak_ptr'].includes(name)){
    methods('reset','void','…')
    if(name!=='weak_ptr')methods('get',(args[0]||'T')+'*')
    if(name==='unique_ptr')methods('release',(args[0]||'T')+'*')
    else methods('use_count','long')
    if(name==='weak_ptr'){methods('lock','shared_ptr<'+elem+'>');methods('expired','bool')}
  }
  if(name==='optional'){methods('value',elem);methods('has_value','bool');methods('reset','void');methods('value_or',elem,'fallback')}
  if(['cin','cout','istream','ostream','fstream','ifstream','ofstream','stringstream','istringstream','ostringstream'].includes(name)){
    methods('good fail eof bad','bool');methods('clear','void');methods('tie','ostream*','…')
    if(name.includes('fstream')){methods('open','void','path');methods('close','void');methods('is_open','bool')}
    if(name.includes('stringstream'))methods('str','string')
    if(!/^(cout|ostream|ofstream|ostringstream)$/.test(name)){methods('get peek','int');methods('read getline ignore seekg','','…')}
    if(!/^(cin|istream|ifstream|istringstream)$/.test(name)){methods('write put precision setf','','…');methods('flush','ostream')}
  }
  if(name==='bitset'){methods('set reset flip','bitset','…');methods('test','bool','pos');methods('any all none','bool');methods('count','size_t');methods('to_string','string')}
  return result
}
