import { test } from "node:test"
import assert from "node:assert/strict"
import { openAsBlob, readFileSync } from "node:fs"
import { deflateRawSync } from "node:zlib"
import { parseExerciseCsv, openExerciseZip, zipAliases, matchZipExercise } from "../lib/local-exercise-zip.ts"

const root="exercises-gifs-main/"
const gif=Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7","base64")
function crc32(bytes) {
  let crc=0xffffffff
  for (const b of bytes) {
    crc^=b
    for(let j=0;j<8;j++) crc=(crc>>>1)^((crc&1)?0xedb88320:0)
  }
  return (crc^0xffffffff)>>>0
}
function buildZip(files) {
  const local=[], directory=[]
  let offset=0
  for (const [name, data] of files) {
    const n=Buffer.from(name), raw=Buffer.from(data), compressed=deflateRawSync(raw), crc=crc32(raw)
    const h=Buffer.alloc(30); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20,4); h.writeUInt16LE(8,8); h.writeUInt32LE(crc,14); h.writeUInt32LE(compressed.length,18); h.writeUInt32LE(raw.length,22); h.writeUInt16LE(n.length,26)
    const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(compressed.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42)
    local.push(h,n,compressed);directory.push(c,n);offset+=h.length+n.length+compressed.length
  }
  const d=Buffer.concat(directory),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(files.length,8);e.writeUInt16LE(files.length,10);e.writeUInt32LE(d.length,12);e.writeUInt32LE(offset,16)
  return Buffer.concat([...local,d,e])
}
const csv='id,name,equipment,instructions/0\n0585,lever leg extension,leverage machine,"Quoted, instruction with ""escaped"" words"\n0168,cable hip adduction,cable,"other"\n'
const validFiles=[[root+"exercises.csv",csv],[root+"assets/0585.gif",gif],[root+"assets/0168.gif",gif]]

test("match PT-BR exactly against ZIP-specific ID and expected name; never borrow Vital IDs",()=>{
  const rows=parseExerciseCsv(csv)
  assert.equal(matchZipExercise(rows,"CADEIRA EXTENSORA",()=>true)?.id,"0585")
  assert.equal(matchZipExercise(rows,"Cadeira Extensora",()=>false),undefined)
  assert.equal(matchZipExercise(rows,"extensora unilateral",()=>true),undefined)
  assert.equal(matchZipExercise(rows,"lever leg extension",()=>true)?.id,"0585")
  assert.equal(matchZipExercise([{id:"0168",name:"lever leg extension",equipment:"machine"}],"cadeira extensora",()=>true),undefined)
  assert.equal(matchZipExercise([{id:"0585",name:"cable hip adduction",equipment:"machine"}],"cadeira extensora",()=>true),undefined)
  assert.equal(matchZipExercise([...rows,{id:"0001",name:"lever leg extension",equipment:"machine"}],"lever leg extension",()=>true),undefined)
  assert.throws(()=>parseExerciseCsv('id,name,equipment\n0585,"bad,cable'))
  assert.throws(()=>parseExerciseCsv('id,name,equipment\n0585,exercise,cable\n0585,other,cable'))
})

test("ZIP parser uses deflate, verifies CRC and GIF bytes, rejects unsafe paths and duplicate archive names",async()=>{
  const archive=await openExerciseZip(new Blob([buildZip(validFiles)])),entry=archive.find("cadeira extensora")
  assert.equal(archive.count,2)
  assert.ok(entry)
  const image=await archive.readGif(entry)
  assert.equal(image.type,"image/gif")
  assert.deepEqual(Buffer.from(await image.arrayBuffer()),gif)
  await assert.rejects(archive.readGif({id:"0585",name:"wrong name",equipment:"machine"}))
  await assert.rejects(openExerciseZip(new Blob([buildZip([...validFiles,[root+"assets/../../evil.gif",gif]])])))
  await assert.rejects(openExerciseZip(new Blob([buildZip([...validFiles,validFiles[1]])])))
  const bad=buildZip(validFiles);bad[75]^=255
  await assert.rejects(openExerciseZip(new Blob([bad])))
  const fake=await openExerciseZip(new Blob([buildZip([[root+"exercises.csv",csv],[root+"assets/0585.gif",Buffer.from("not a GIF")]])]))
  await assert.rejects(fake.readGif(fake.find("cadeira extensora")))
})

test("local ZIP is never transmitted or persisted",()=>{
  const reader=readFileSync(new URL("../lib/local-exercise-zip.ts",import.meta.url),"utf8")
  const picker=readFileSync(new URL("../components/local-exercise-library.tsx",import.meta.url),"utf8")
  assert.doesNotMatch(reader+"\n"+picker,/\bfetch\s*\(|XMLHttpRequest|FormData\s*\(|localStorage|sessionStorage|indexedDB/)
})

test("original user ZIP catalog validates all curated matches and GIF extraction", {skip:!process.env.ZIP_FIXTURE},async()=>{
  const archive=await openExerciseZip(await openAsBlob(process.env.ZIP_FIXTURE))
  assert.equal(archive.count,1323)
  for(const [id,expected,names] of zipAliases){
    for(const name of names){
      const result=archive.find(name)
      assert.equal(result?.id,id,name)
      assert.equal(result?.name,expected,name)
    }
    const image=await archive.readGif(archive.find(names[0]))
    assert.ok(image.size>0,id)
  }
  assert.equal(archive.find("elevação pélvica no smith"),undefined)
  assert.equal(archive.find("mergulho no banco com pés apoiados no chão"),undefined)
  assert.equal(archive.find("rosca direta"),undefined)
  assert.equal(archive.find("prancha"),undefined)
})
