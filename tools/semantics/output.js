import assert from "node:assert/strict"

// Keep the production control flow. Replace the ABI boundary with a
// stateful recorder; never load a system library in this test.
export function audioProbe(src){
  function part(a,b){
    const start=src.indexOf(a),end=b?src.indexOf(b,start):src.length
    assert(start>=0&&end>start)
    return src.slice(start,end)
  }
  const probe=(part("priv fn library","pub struct Audio")+
    part("pub fn Audio.close","@derive(Copy) priv struct MonoOutput")+
    part("priv fn init(mut","pub fn Audio.open")+part("pub fn Audio.sound"))
    .replaceAll(" needs { AudioHost }","")
    .replaceAll("std.os.target_os()","host.os")
    .replaceAll("std.ffi.CStr","str").replaceAll(/\bc"/g,'"')
    .replaceAll(/AudioHost\.(\w+)\(/g,"mock_$1(mut host,")
    .replaceAll("library()","probe_library(mut host)")
    .replaceAll("lookup(lib,","probe_lookup(mut host,lib,")
    .replace("fn probe_library(mut host)","fn probe_library(mut host:SoundLog)")
    .replace("fn lookup(lib:","fn probe_lookup(mut host:SoundLog,lib:")
    .replace("fn Audio.close(","fn probe_close(mut host:SoundLog,")
    .replace("fn Audio.sound(","fn probe_sound(mut host:SoundLog,")
    .replace("fn init(","fn probe_init(mut host:SoundLog,")
  assert(!probe.includes("AudioHost"))
  return probe
}
