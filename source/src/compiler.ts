export const sample = {
  code: '#include <iostream>\n#include <string>\nusing namespace std;\n\nint main() {\n    string ten;\n    getline(cin, ten);\n    cout << "Xin chào, " << ten << "!";\n    return 0;\n}',
}
const encoder = new TextEncoder()
const decoder = new TextDecoder()
const separator = '__PLATEN_RESULT_1__:'
const maxInput = 64 * 1024

// The remote executor accepts a single stdin buffer per invocation. Replay
// completed lines until libc requests another one, preserving prompt order.
const readMark = '__PLATEN_LINE_901A__'
const waitMark = '__PLATEN_WAIT_901A__'
const endMark = '__PLATEN_END_901A__'
export function expectsInput(all:string) {
  const tokens=all.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,' ')
  if (!/\b(?:cin|[vf]?scanf|getchar|getc|fgets|gets|stdin)\b/.test(tokens)) return false
  // A program that reopens stdin owns that stream and reads its attached file.
  return !/\bfreopen(?:64)?\s*\([^;]*,\s*stdin\s*\)/.test(tokens)
}
function consoleSource(code:string,all:string){
  if(!expectsInput(all))return null
  return String.raw`#include <iostream>
#include <cstdio>
#include <cstdlib>
#include <unistd.h>
#include <ext/stdio_sync_filebuf.h>
namespace platen_console {
FILE *source = stdin;
FILE *display = fdopen(dup(1), "w");
bool final_input = std::fgetc(source) == '1';
bool line_start = true;
void mark(const char *s) {
  std::cout.flush();
  std::fflush(stdout);
  if (display) {
    std::fputs(s,display);
    std::fflush(display);
  }
}
ssize_t read_line(void *, char *dst, size_t capacity) {
  size_t count = 0;
  while (count < capacity) {
    int next = std::fgetc(source);
    if (next == EOF) {
      if (count || final_input) break;
      mark("${waitMark}");
      std::fflush(nullptr);
      std::_Exit(0);
    }
    if (line_start) mark("${readMark}");
    dst[count++] = static_cast<char>(next);
    line_start = next == '\n';
    if (line_start) break;
  }
  return count;
}
struct Terminal {
  FILE *input = fopencookie(nullptr,"r",{read_line,nullptr,nullptr,nullptr});
  __gnu_cxx::stdio_sync_filebuf<char> buffer{input};
  __gnu_cxx::stdio_sync_filebuf<char> output{stdout};
  Terminal() {
    std::ios_base::sync_with_stdio(false);
    stdin = input;
    std::cin.rdbuf(&buffer);
    std::cout.rdbuf(&output);
  }
  ~Terminal() {
    mark("${endMark}");
    std::cout.rdbuf(nullptr);
    std::cin.rdbuf(nullptr);
    stdin = source;
  }
} terminal;
}
#line 1 "main.cpp"
${code}`
}

function transcript(result, input) {
  const pending = result.output.endsWith(waitMark)
  const suffix = pending ? waitMark : endMark
  const text = result.output.endsWith(suffix) ? result.output.slice(0,-suffix.length) : result.output
  const segments = text.split(readMark)
  const lines = input.split('\n')
  const entries = []
  segments.forEach((output,index)=>{
    if(index) entries.push({input:true, text:(lines[index-1]??'')+'\n'})
    if(output) entries.push({input:false,text:output})
  })
  return {...result,output:segments.join(''),entries,pending:pending && result.status!=='runtime'}
}

// Keep the original stderr open across freopen. Export only the regular files
// the program creates in its working directory, using a length-checked envelope.
function withFiles(code:string, file:{name:string,bytes:Uint8Array}|null, original:string) {
  if (!file && !/\b(?:\w*fstream\w*|fopen\w*|freopen\w*|open|creat|filesystem|fwrite|tmpfile)\b/.test(original)) return code
  let data = ''
  if (file) {
    if (!/^[\p{L}\p{M}\p{N}_][\p{L}\p{M}\p{N} .-]{0,99}$/u.test(file.name) || /^(example\.cpp|output\.s|main\.cpp)$/.test(file.name)) {
      throw new Error('Tên tệp đầu vào không hợp lệ. Hãy dùng tên đơn giản như BAI1.INP.')
    }
    if (file.bytes.length > maxInput) throw new Error('Tệp đầu vào vượt quá 64 KiB.')
    data = Array.from(file.bytes, value => '\\x' + value.toString(16).padStart(2,'0')).join('')
  }
  return String.raw`#include <iostream>
#include <fstream>
#include <filesystem>
#include <set>
#include <unistd.h>
namespace platen_io {
namespace fs = std::filesystem;
const char initial[] = "${data}";
const char name[] = "${file?.name || ''}";
struct Collector {
  int channel = dup(2);
  std::set<fs::path> existed;
  Collector() {
    for (auto &e : fs::directory_iterator(".")) existed.insert(e.path());
    if (*name) std::ofstream(name, std::ios::binary).write(initial, sizeof(initial)-1);
  }
  static void hex(FILE *dest, const std::string &s) {
    const char *digits = "0123456789abcdef";
    for (unsigned char c : s) {
      std::fputc(digits[c >> 4], dest);
      std::fputc(digits[c & 15], dest);
    }
  }
  ~Collector() {
    std::cout.flush();
    std::cerr.flush();
    std::fflush(nullptr);
    FILE *out = fdopen(channel, "w");
    if (!out) return;
    size_t left = 15000;
    std::error_code err;
    for (auto &e : fs::directory_iterator(".", err)) {
      if (existed.count(e.path()) || !fs::is_regular_file(e.symlink_status(err))) continue;
      auto path = e.path().filename().string();
      std::ifstream f(e.path(), std::ios::binary);
      if (!f) continue;
      std::string buf(65537, '\0');
      f.read(buf.data(), buf.size());
      buf.resize(f.gcount());
      if (path == name && buf == std::string(initial,sizeof(initial)-1)) continue;
      std::fprintf(out,"\n${separator}");
      hex(out, path);
      if (buf.size() > left) std::fprintf(out,":large:\n");
      else {
        left -= buf.size();
        std::fprintf(out,":%zu:",buf.size());
        hex(out,buf);
        std::fputc('\n',out);
      }
    }
    std::fclose(out);
  }
} export_files;
}
#line 1 "main.cpp"
${code}`
}

function unhex(s) {
  const bytes = new Uint8Array(s.length / 2)
  for (let i=0; i<bytes.length; i++) bytes[i] = parseInt(s.slice(i*2,i*2+2),16)
  return bytes
}
function lines(list) {
  return (list || []).map(row => row.text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, ''))
}
function diagnostics(list) {
  return lines(list).join('\n').replace(/(?:\/app\/)?example\.cpp|<source>/g, 'main.cpp')
}
function parseResult(result) {
  const build = result.buildResult || result
  if (!result.didExecute || build.code !== 0) {
    const message = diagnostics(build.stderr) || diagnostics(result.stderr) || result.error || 'Không thể biên dịch chương trình.'
    return {status:'compile', message, files:[], output:'', line:Number(message.match(/main\.cpp:(\d+)/)?.[1])}
  }
  const files = []
  const errors = []
  for (const row of lines(result.stderr)) {
    if (!row.startsWith(separator)) {
      errors.push(row)
      continue
    }
    const [key,size,hex] = row.slice(separator.length).split(':')
    if (!/^(?:[\da-f]{2})+$/.test(key)) continue
    const name = decoder.decode(unhex(key)).replace(/[\\/\0\r\n]/g, '_')
    if (size === 'large') errors.push(name + ' vượt giới hạn xuất tổng cộng 15.000 byte.')
    else if (hex?.length === 2*Number(size) && /^[\da-f]*$/.test(hex)) files.push({name,bytes:unhex(hex)})
    else errors.push('Máy chủ đã cắt bớt tệp ' + name + '.')
  }
  if (result.truncated) errors.push('Máy chủ đã cắt bớt dữ liệu trả về.')
  if (result.timedOut) errors.push('Chương trình chạy quá thời gian cho phép.')
  else if (result.code !== 0) errors.push('Chương trình kết thúc với mã ' + result.code + '.')
  const message = [diagnostics(build.stderr),errors.join('\n').trim()].filter(Boolean).join('\n')
  return {status: result.timedOut || result.code !== 0 ? 'runtime' : message ? 'notice' : 'ok',
    message, files, output:lines(result.stdout).join('\n'), ms: result.execTime}
}

import type {cppProject} from './cpp-project'
type Program=ReturnType<typeof cppProject>&{input?:string,standard?:string,file?:{name:string,bytes:Uint8Array}|null,eof?:boolean}
const cache=new Map<string,any>()
export async function compile({code,all,extra,units,paths,input='',standard='20',file=null,eof=false}:Program,signal:AbortSignal) {
  if (!code.trim()) throw new Error('Hãy viết mã C++ trước khi chạy.')
  if (encoder.encode(input).length > maxInput) throw new Error('Dữ liệu nhập vượt quá 64 KiB.')
  const interactive=consoleSource(code,all)
  const request = {
    source:withFiles(interactive??code,file,all),
    files:extra,
    options:{
      userArguments:['-std=gnu++'+standard,'-g0','-pipe','-fdiagnostics-color=never',...units].join(' '),
      executeParameters:{args:[],stdin:interactive?(eof?'1':'0')+input:input},
      compilerOptions:{executorRequest:true},
      filters:{execute:true}
    }
  }
  const body=JSON.stringify(request)
  // Reuse prompts only. Every completed run is still executed by the compiler service.
  const reusable=interactive&&!file&&body.length<160000&&!/\b(rand|random|time|chrono|random_device|srand|__TIME__|__DATE__|clock|getpid|fstream|freopen)\b/.test(all)
  if(reusable&&cache.has(body))return {...cache.get(body),cached:true,wall:0}
  const start=performance.now()
  const response = await fetch('https://godbolt.org/api/compiler/g142/compile', {
    method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},
    body,signal,referrerPolicy:'no-referrer'
  })
  if (response.status===429) throw new Error('Máy chủ đang giới hạn lượt chạy. Hãy chờ một chút rồi thử lại.')
  if (!response.ok) throw new Error('Máy chủ biên dịch trả về lỗi '+response.status+'. Hãy thử lại.')
  const result=parseResult(await response.json())
  const data=interactive && result.status!=='compile' ? transcript(result,input) : result
  if(data.status==='compile'){
    const hit=String(data.message).match(/^(.+?):(\d+)(?::\d+)?:\s*(?:fatal )?error:/m)
    data.path=hit&&paths.includes(hit[1])?hit[1]:null
    data.line=data.path?Number(hit[2]):null
  }
  data.wall=Math.round(performance.now()-start)
  if(reusable&&data.pending){
    if(cache.size>=12)cache.delete(cache.keys().next().value)
    cache.set(body,data)
  }
  return data
}
