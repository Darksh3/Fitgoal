// Browser-only ZIP reader. No upload, no network access, no persistence, no filesystem writes.
const ROOT = "exercises-gifs-main/"
const CSV = ROOT + "exercises.csv"
const MAX_ARCHIVE = 512 * 1024 * 1024
const MAX_GIF = 4 * 1024 * 1024
const MAX_CSV = 3 * 1024 * 1024
const decoder = new TextDecoder("utf-8", { fatal: true })
const fail = () => { throw new Error("ZIP incompatível ou corrompido. Selecione o arquivo original exercises-gifs-main.zip.") }
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength)
const get16 = (b: DataView, p: number) => b.getUint16(p, true)
const get32 = (b: DataView, p: number) => b.getUint32(p, true)
type Entry = { name: string; flags: number; method: number; crc: number; compressed: number; size: number; offset: number }
export type ZipExercise = { id: string; name: string; equipment: string }
export type ZipExerciseArchive = { count: number; find: (name: string) => ZipExercise | undefined; readGif: (entry: ZipExercise) => Promise<Blob> }
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()

// Source-specific IDs, intentionally NOT the IDs in the Vital Animations MP4 samples.
// Every alias is checked against BOTH the CSV ID and the full English name before playback.
export const zipAliases: readonly (readonly [string, string, readonly string[]])[] = [
  ["0025", "barbell bench press", ["supino reto com barra", "supino reto barra"]],
  ["0289", "dumbbell bench press", ["supino reto com halteres", "supino reto halteres"]],
  ["0047", "barbell incline bench press", ["supino inclinado com barra", "supino inclinado barra"]],
  ["0314", "dumbbell incline bench press", ["supino inclinado com halteres", "supino inclinado halteres"]],
  ["0033", "barbell decline bench press", ["supino declinado com barra", "supino declinado barra"]],
  ["0301", "dumbbell decline bench press", ["supino declinado com halteres"]],
  ["0030", "barbell close-grip bench press", ["supino fechado com barra"]],
  ["0748", "smith bench press", ["supino reto no smith", "supino reto na máquina smith"]],
  ["0757", "smith incline bench press", ["supino inclinado no smith"]],
  ["0308", "dumbbell fly", ["crucifixo reto com halteres", "crucifixo reto halteres"]],
  ["0319", "dumbbell incline fly", ["crucifixo inclinado com halteres"]],
  ["0302", "dumbbell decline fly", ["crucifixo declinado com halteres"]],
  ["0596", "lever seated fly", ["peck deck", "pec deck", "voador peitoral"]],
  ["0227", "cable standing fly", ["crucifixo em pé na polia", "crossover em pé na polia"]],
  ["0027", "barbell bent over row", ["remada curvada com barra", "remada curvada barra"]],
  ["0292", "dumbbell one arm bent-over row", ["remada curvada unilateral com halter", "remada curvada unilateral com halteres"]],
  ["0293", "dumbbell bent over row", ["remada curvada com halteres"]],
  ["0861", "cable seated row", ["remada sentada na polia"]],
  ["0180", "cable low seated row", ["remada baixa na polia", "remada baixa na polia sentada"]],
  ["0606", "lever t bar row", ["remada cavalinho na máquina", "remada t na máquina"]],
  ["3017", "barbell pendlay row", ["remada pendlay com barra"]],
  ["0245", "cable underhand pulldown", ["puxada na polia com pegada supinada", "puxada alta supinada na polia"]],
  ["2616", "cable lateral pulldown with v-bar", ["puxada na polia com triângulo"]],
  ["0652", "pull-up", ["barra fixa pronada"]],
  ["1429", "wide grip pull-up", ["barra fixa com pegada aberta", "barra fixa pronada aberta"]],
  ["1326", "chin-up", ["barra fixa supinada", "barra fixa com pegada supinada"]],
  ["0651", "pull up (neutral grip)", ["barra fixa neutra", "barra fixa com pegada neutra"]],
  ["0017", "assisted pull-up", ["barra fixa assistida"]],
  ["0334", "dumbbell lateral raise", ["elevação lateral com halteres", "elevação lateral halteres"]],
  ["0178", "cable lateral raise", ["elevação lateral na polia"]],
  ["0323", "dumbbell incline one arm lateral raise", ["elevação lateral unilateral no banco inclinado", "elevação lateral unilateral banco inclinado", "elevação lateral unilateral com halter no banco inclinado"]],
  ["0310", "dumbbell front raise", ["elevação frontal com halteres", "elevação frontal halteres"]],
  ["0041", "barbell front raise", ["elevação frontal com barra"]],
  ["0162", "cable front raise", ["elevação frontal na polia"]],
  ["0405", "dumbbell seated shoulder press", ["desenvolvimento sentado com halteres", "desenvolvimento com halteres sentado"]],
  ["0426", "dumbbell standing overhead press", ["desenvolvimento em pé com halteres", "desenvolvimento com halteres em pé"]],
  ["0091", "barbell seated overhead press", ["desenvolvimento sentado com barra"]],
  ["2137", "dumbbell arnold press", ["desenvolvimento arnold", "desenvolvimento arnold com halteres"]],
  ["0602", "lever seated reverse fly", ["crucifixo inverso na máquina", "voador inverso na máquina"]],
  ["0225", "cable standing cross-over high reverse fly", ["crucifixo inverso alto em pé na polia"]],
  ["0031", "barbell curl", ["rosca direta com barra", "rosca direta barra"]],
  ["0447", "ez barbell curl", ["rosca direta com barra w", "rosca direta com barra ez"]],
  ["0294", "dumbbell biceps curl", ["rosca direta com halteres", "rosca bíceps com halteres", "rosca de bíceps com halteres", "rosca simultânea com halteres"]],
  ["0285", "dumbbell alternate biceps curl", ["rosca alternada com halteres"]],
  ["0313", "dumbbell hammer curl", ["rosca martelo com halteres", "rosca martelo halteres"]],
  ["0165", "cable hammer curl (with rope)", ["rosca martelo na polia com corda", "rosca martelo com corda"]],
  ["0070", "barbell preacher curl", ["rosca scott com barra reta"]],
  ["0372", "dumbbell preacher curl", ["rosca scott com halteres"]],
  ["0297", "dumbbell concentration curl", ["rosca concentrada com halter", "rosca concentrada com halteres"]],
  ["0315", "dumbbell incline biceps curl", ["rosca inclinada com halteres"]],
  ["0868", "cable curl", ["rosca direta na polia"]],
  ["0200", "cable pushdown (with rope attachment)", ["tríceps na polia com corda", "tríceps corda", "tríceps corda na polia"]],
  ["0201", "cable pushdown", ["tríceps na polia com barra reta", "tríceps barra reta na polia"]],
  ["0241", "cable triceps pushdown (v-bar)", ["tríceps na polia com barra v"]],
  ["0060", "barbell lying triceps extension skull crusher", ["tríceps testa com barra", "tríceps testa barra"]],
  ["0351", "dumbbell lying triceps extension", ["tríceps testa com halteres"]],
  ["0333", "dumbbell kickback", ["tríceps coice com halteres", "tríceps coice com halter"]],
  ["0194", "cable overhead triceps extension (rope attachment)", ["tríceps francês na polia com corda", "tríceps francês com corda"]],
  ["0814", "triceps dip", ["mergulho nas paralelas", "mergulho em barras paralelas", "tríceps nas paralelas", "tríceps paralelas"]],
  ["0812", "triceps dip (bench leg)", ["mergulho no banco com pés apoiados em outro banco"]],
  ["0043", "barbell full squat", ["agachamento completo com barra", "agachamento livre profundo com barra"]],
  ["1436", "barbell high bar squat", ["agachamento com barra alta", "agachamento livre com barra alta"]],
  ["1435", "barbell low bar squat", ["agachamento com barra baixa", "agachamento livre com barra baixa"]],
  ["0042", "barbell front squat", ["agachamento frontal com barra", "agachamento frontal"]],
  ["0029", "barbell clean-grip front squat", ["agachamento frontal pegada clean", "agachamento frontal com pegada clean"]],
  ["0739", "sled 45в° leg press", ["leg press 45 graus", "leg press 45"]],
  ["0743", "sled hack squat", ["agachamento hack", "agachamento na máquina hack"]],
  ["0770", "smith squat", ["agachamento no smith", "agachamento na máquina smith"]],
  ["0586", "lever lying leg curl", ["mesa flexora", "flexora deitada", "flexão de pernas deitado", "leg curl deitado"]],
  ["0599", "lever seated leg curl", ["cadeira flexora", "flexora sentada", "flexão de pernas sentado"]],
  ["0585", "lever leg extension", ["cadeira extensora", "extensora", "extensão de pernas na máquina", "extensão de joelhos na máquina"]],
  ["0432", "dumbbell stiff leg deadlift", ["stiff com halteres", "stiff halteres"]],
  ["0085", "barbell romanian deadlift", ["levantamento terra romeno com barra", "terra romeno com barra"]],
  ["1459", "dumbbell romanian deadlift", ["levantamento terra romeno com halteres", "terra romeno com halteres"]],
  ["0032", "barbell deadlift", ["levantamento terra com barra", "levantamento terra convencional com barra"]],
  ["0117", "barbell sumo deadlift", ["levantamento terra sumô com barra", "terra sumô com barra"]],
  ["1760", "dumbbell goblet squat", ["agachamento goblet com halter"]],
  ["0336", "dumbbell lunge", ["afundo com halteres"]],
  ["0410", "dumbbell single leg split squat", ["agachamento búlgaro com halteres"]],
  ["0431", "dumbbell step-up", ["step up com halteres", "subida no banco com halteres"]],
  ["0597", "lever seated hip abduction", ["cadeira abdutora", "abdutora sentada"]],
  ["0598", "lever seated hip adduction", ["cadeira adutora", "adutora sentada"]],
  ["0605", "lever standing calf raise", ["panturrilha em pé na máquina", "elevação de panturrilha em pé na máquina"]],
  ["0594", "lever seated calf raise", ["panturrilha sentada na máquina", "elevação de panturrilha sentada na máquina"]],
  ["1391", "sled calf press on leg press", ["panturrilha no leg press"]],
  ["0417", "dumbbell standing calf raise", ["panturrilha em pé com halteres"]],
  ["1373", "bodyweight standing calf raise", ["panturrilha em pé com peso corporal"]],
  ["0662", "push-up", ["flexão de braço", "flexão de braços", "flexão de braços tradicional"]],
  ["0259", "close-grip push-up", ["flexão fechada", "flexão de braços fechada"]],
  ["2398", "close-grip push-up (on knees)", ["flexão fechada com joelhos apoiados", "flexão fechada de joelhos", "flexão fechada com apoio dos joelhos"]],
  ["0274", "crunch floor", ["abdominal crunch no chão", "abdominal curto no chão"]],
  ["0276", "dead bug", ["dead bug", "besouro morto"]],
  ["0872", "reverse crunch", ["abdominal reverso", "abdominal invertido"]],
  ["0687", "russian twist", ["abdominal russo", "rotação russa"]],
  ["0472", "hanging leg raise", ["elevação de pernas na barra fixa"]],
  ["0175", "cable kneeling crunch", ["abdominal na polia ajoelhado", "crunch na polia ajoelhado"]],
  ["0630", "mountain climber", ["escalador", "mountain climber"]],
  ["1160", "burpee", ["burpee"]],
  ["2133", "farmers walk", ["caminhada do fazendeiro"]],
  ["0375", "dumbbell pullover", ["pullover com halter", "pullover com halteres"]],
  ["0406", "dumbbell shrug", ["encolhimento com halteres"]],
  ["0095", "barbell shrug", ["encolhimento com barra"]],
  ["3666", "walking on incline treadmill", ["caminhada na esteira inclinada", "esteira caminhada inclinada"]],
]
const aliases = new Map<string, { id: string; expected: string }>()
for (const [id, expected, names] of zipAliases) {
  for (const n of names) {
    const key = normalize(n)
    if (aliases.has(key) && aliases.get(key)?.id !== id) throw new Error("Ambiguous curated ZIP alias")
    aliases.set(key, { id, expected })
  }
}

export function matchZipExercise(rows: readonly ZipExercise[], name: string, hasGif: (id: string) => boolean): ZipExercise | undefined {
  const key = normalize(name)
  if (!key) return
  const alias = aliases.get(key)
  const candidates = alias ? rows.filter(r => r.id === alias.id && normalize(r.name) === normalize(alias.expected)) :
    rows.filter(r => normalize(r.name) === key)
  // Fail closed for duplicates or missing GIFs; no substring, keyword, equipment or similarity match.
  return candidates.length === 1 && !["0756", "0496"].includes(candidates[0].id) && hasGif(candidates[0].id) ? candidates[0] : undefined
}

async function bytes(file: Blob, start: number, end: number): Promise<Uint8Array> {
  if (!Number.isSafeInteger(start) || start < 0 || end < start || end > file.size) fail()
  return new Uint8Array(await file.slice(start, end).arrayBuffer())
}

async function readIndex(file: Blob): Promise<{ entries: Map<string, Entry>; directoryOffset: number }> {
  if (file.size < 22 || file.size > MAX_ARCHIVE) fail()
  const tailStart = Math.max(0, file.size - 65557)
  const tail = view(await bytes(file, tailStart, file.size))
  let end = tail.byteLength - 22
  for (; end >= 0; end--) {
    if (get32(tail, end) === 0x06054b50 && end + 22 + get16(tail, end + 20) === tail.byteLength) break
  }
  if (end < 0 || get16(tail, end + 4) || get16(tail, end + 6)) fail()
  const count = get16(tail, end + 10), size = get32(tail, end + 12), offset = get32(tail, end + 16)
  if (count !== get16(tail, end + 8) || count < 1 || count > 2000 || size > 2 * 1024 * 1024 ||
      offset + size !== tailStart + end) fail()
  const directory = await bytes(file, offset, offset + size), d = view(directory)
  const entries = new Map<string, Entry>(), seen = new Set<string>()
  let p = 0
  for (let i = 0; i < count; i++) {
    if (p + 46 > d.byteLength || get32(d, p) !== 0x02014b50) fail()
    const flags = get16(d,p+8), method = get16(d,p+10), crc = get32(d,p+16), compressed = get32(d,p+20), length = get32(d,p+24)
    const n = get16(d,p+28), extra = get16(d,p+30), comment = get16(d,p+32), local = get32(d,p+42)
    if (p + 46 + n + extra + comment > d.byteLength || n > 180 || get16(d,p+34) || (flags & ~0x800) || ![0,8].includes(method)) fail()
    const name = decoder.decode(directory.subarray(p+46,p+46+n))
    if (!name.startsWith(ROOT) || /[\\\x00-\x1f]/.test(name) || name.split("/").some(part => part === "." || part === "..") || seen.has(name)) fail()
    seen.add(name)
    const gif = /^exercises-gifs-main\/assets\/\d{4}\.gif$/.test(name)
    if (gif || name === CSV) {
      const limit = gif ? MAX_GIF : MAX_CSV
      if (length < 1 || length > limit || compressed < 1 || compressed > limit || local + 30 + n + compressed > offset) fail()
      entries.set(name,{ name, flags, method, crc, compressed, size:length, offset:local })
    }
    p += 46+n+extra+comment
  }
  if (p !== d.byteLength || !entries.has(CSV)) fail()
  return {entries,directoryOffset:offset}
}
function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (const b of data) {
    crc ^= b
    for(let j=0;j<8;j++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}
async function extract(file: Blob, e: Entry, directoryOffset: number): Promise<Uint8Array> {
  const header = view(await bytes(file, e.offset, e.offset+30))
  if (get32(header,0) !== 0x04034b50 || get16(header,6)!==e.flags || get16(header,8)!==e.method ||
      get32(header,14)!==e.crc || get32(header,18)!==e.compressed || get32(header,22)!==e.size) fail()
  const n = get16(header,26), extra = get16(header,28), begin = e.offset+30+n+extra
  if (begin+e.compressed > directoryOffset || decoder.decode(await bytes(file,e.offset+30,e.offset+30+n))!==e.name) fail()
  const out = new Uint8Array(e.size)
  if (e.method === 0) {
    if (e.size !== e.compressed) fail()
    out.set(await bytes(file,begin,begin+e.compressed))
  } else {
    const stream = file.slice(begin,begin+e.compressed).stream().pipeThrough(new DecompressionStream("deflate-raw"))
    const reader=stream.getReader()
    let pos=0
    try {
      for (;;) {
        const {done,value}=await reader.read()
        if(done) break
        if(pos+value.length>out.length) fail()
        out.set(value,pos); pos+=value.length
      }
      if(pos!==out.length) fail()
    } finally { await reader.cancel().catch(()=>{}); reader.releaseLock() }
  }
  if(crc32(out)!==e.crc) fail()
  return out
}
export function parseExerciseCsv(csv: string): ZipExercise[] {
  const records: string[][] = []
  let row:string[]=[], field="", quoted=false, closed=false
  const pushField=()=>{row.push(field);field="";closed=false}
  const pushRow=()=>{pushField();records.push(row);row=[]}
  for(let i=0;i<csv.length;i++){
    const c=csv[i]
    if(quoted){
      if(c==='"'){if(csv[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}
      else field+=c
    }else if(c===','){pushField()}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&csv[i+1]==='\n')i++;pushRow()}
    else if(c==='"'&&!field&&!closed){quoted=true}
    else{if(closed||c==='"')fail();field+=c}
  }
  if(quoted)fail()
  if(field||row.length||closed)pushRow()
  const head=records.shift()?.map(v=>v.trim().replace(/^\uFEFF/,""))??[]
  const ix=head.indexOf("id"), nx=head.indexOf("name"), ex=head.indexOf("equipment")
  if(ix<0||nx<0||ex<0||records.length<1||records.length>2000) fail()
  const ids=new Set<string>(), result:ZipExercise[]=[]
  for(const r of records){
    if(r.length===1&&!r[0])continue
    const id=r[ix],name=r[nx],equipment=r[ex]
    if(r.length!==head.length||!/^\d{4}$/.test(id)||ids.has(id)||!name||name.length>180||!equipment||equipment.length>80)fail()
    ids.add(id);result.push({id,name,equipment})
  }
  return result
}
export async function openExerciseZip(file: Blob): Promise<ZipExerciseArchive> {
  const {entries,directoryOffset}=await readIndex(file)
  const csv=await extract(file,entries.get(CSV)!,directoryOffset)
  const rows=parseExerciseCsv(decoder.decode(csv))
  const path=(id:string)=>ROOT+"assets/"+id+".gif"
  const hasGif=(id:string)=>entries.has(path(id))
  const count=rows.filter(r=>hasGif(r.id)).length
  if(!count)fail()
  return {
    count,
    find:(name)=>matchZipExercise(rows,name,hasGif),
    async readGif(entry){
      if(!rows.some(r=>r.id===entry.id&&r.name===entry.name)||!hasGif(entry.id))fail()
      const data=await extract(file,entries.get(path(entry.id))!,directoryOffset)
      const signature=new TextDecoder().decode(data.subarray(0,6))
      if(data.length<10||!["GIF87a","GIF89a"].includes(signature))fail()
      const d=view(data), width=get16(d,6),height=get16(d,8)
      if(!width||!height||width>1024||height>1024)fail()
      return new Blob([data.buffer as ArrayBuffer],{type:"image/gif"})
    },
  }
}
