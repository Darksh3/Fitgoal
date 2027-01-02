export const POSTER_BATCH_LIMIT=12
export const POSTER_MAX_BYTES=32_768
export type PosterRef={source:'zip'|'local';id:string}
export const posterKey=(r:PosterRef)=>`${r.source}:${r.id}`
export function parsePosterRefs(input:unknown):PosterRef[]|null{
  if(!Array.isArray(input)||!input.length||input.length>POSTER_BATCH_LIMIT)return null
  const refs=new Map<string,PosterRef>()
  for(const raw of input){
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==2||!['zip','local'].includes(raw.source)||typeof raw.id!=='string'||!/^\d{4}$/.test(raw.id))return null
    const r:PosterRef={source:raw.source,id:raw.id};refs.set(posterKey(r),r)
  }
  return [...refs.values()]
}
export function safePosterData(value:unknown):value is string{
  return typeof value==='string'&&value.length>0&&value.length<=Math.ceil(POSTER_MAX_BYTES/3)*4&&value.startsWith('UklGR')&&/^[A-Za-z0-9+/]+={0,2}$/.test(value)
}
