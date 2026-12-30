import assert from "node:assert/strict"
import {readFileSync} from "node:fs"

// Exercise the actual service calls. Each fault changes one input or
// discards a successful receive; the same oracle checks both runs.
export function failures(units,probes){
  const source=(file,fn)=>{
    const text=readFileSync(`src/${file}.blood`,"utf8")
    const i=text.indexOf("priv fn "+fn+"(")
    assert(i>=0)
    return text.slice(i,text.indexOf("\n}",i)+2)
      .replace(`fn ${fn}(`,`fn watch_${fn}(mut log:Vec<str>,fault:u64,`)
  }
  const sites=[
    ["compiler_check",4,"std.sys.write_text"],["compiler_check",46,"std.sys.Process.run_status"],
    ["load_rules",27,"std.sys.Fs.read_text"],["reported_type",1,"std.json.decode"],
    ["stock_turn",22,"stock_receipt"],["worker",17,"jobs.recv"],["worker",75,"jobs.recv"],
    ["compiler_check",35,"std.sys.arg"],["compiler_check",42,"std.sys.in_dir"],["compiler_check",44,"std.sys.timeout"]
  ]
  for(const [i,[name,index,call]] of sites.entries()){
    const key=`stellar.${name}:${index}`,u=units.find(x=>x.site===key)
    assert.equal(u.role,i<7?"fallible":"write")
    assert(u.code.startsWith(call))
    assert(readFileSync(u.file).subarray(u.offset).toString().startsWith(call))
    probes.set(key,name)
  }
  const cmd=source("bridge","compiler_check")
    .replace('std.path.join(dir,"main.blood")','std.path.join(if fault == 4 { "$dir/absent" } else { dir }, "main.blood")')
    .replace("let cmd =",`log.push("written")
    let cmd =`).replace("command(compiler)",'command(if fault == 46 { "$dir/missing" } else { compiler })')
    .replace("std.sys.arg(mut cmd,arg)",`std.sys.arg(mut cmd,if fault == 35 { "bad" } else { arg }); log.push(cmd.args[cmd.args.len()-1].clone())`)
    .replace("in_dir(mut cmd,dir)",`in_dir(mut cmd,if fault == 42 { "." } else { dir })
    log.push(cmd.cwd.clone())`)
    .replace("timeout(mut cmd,180_000_000_000)",`timeout(mut cmd,if fault == 44 { 181_000_000_000 } else { 180_000_000_000 })
    log.push("\${cmd.timeout_ns}")`)
    .replace("if out.status",`log.push("ran")
    if out.status`)
  const report=source("bridge","reported_type").replace("(json)?",'(if fault == 1 { "{" } else { json })?')
    .replace("=> return .None",'=> { log.push("bad"); return .None }')
    .replace("if report.",'log.push("decoded"); if report.')
  const rules=source("inference","load_rules")
    .replace("join(dir,file)",'join(dir,if fault == 27 && file == "film.blood" { "missing" } else { file })')
    .replace("std.sys.Fs.read_text","try { std.sys.Fs.read_text")
    .replace(" ?? return .None",`? } catch {
            std.sys.IoError { .. } => { log.push("io:$file"); return .None }
            std.Malformed { .. } => { log.push("encoding:$file"); return .None }
        }`)
    .replace("if !parse_clauses",'log.push("read:$file"); if !parse_clauses')
  const stock=source("direct","stock_turn")
    .replace("stock_receipt(compiler,dir,request,source) ?? Option.None",
      `watch_receipt(mut log,fault,compiler,dir,request,source) ?? { log.push("io"); Option<str>.None }`)
  const worker=source("play","worker").replace(/std.sync.ChannelClosed \{\} => (return|break) \}/g,(_,exit)=>{
    const id=exit==="return"?17:75
    return `std.sync.ChannelClosed {} => { log.push("${id}:closed"); if fault == ${id+1} { results.close() }; ${exit} } }
            log.push("${id}:received")
            if fault == ${id} { continue }`
  })
  for(const [body,tokens] of [[cmd,["fault == 4 ","fault == 46 ","fault == 35 ","fault == 42 ","fault == 44 "]],
    [report,["fault == 1 "]],[rules,["fault == 27 "]],[stock,["watch_receipt(","log.push(\"io\")"]],
    [worker,["17:closed","75:closed","17:received","75:received"]]])
    for(const token of tokens)assert.equal(body.split(token).length,2,token)
  return [cmd,report,rules,stock,worker,readFileSync("tools/semantics/failures.blood","utf8")].join("\n")
}
