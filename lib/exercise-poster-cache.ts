import type {PosterRef} from './exercise-poster-contract'
import {posterKey,POSTER_BATCH_LIMIT,safePosterData} from './exercise-poster-contract'

// Volatile and account-scoped. No public URLs, localStorage, or persistent
// browser cache; only already-encrypted catalog posters returned after auth.
export function createPosterCache(getOwner:()=>string|undefined,fetchBatch:(owner:string,refs:PosterRef[])=>Promise<unknown>,now=()=>Date.now()){
  type Pending={ref:PosterRef;resolve:(src:string|undefined)=>void;promise:Promise<string|undefined>}
  let owner:string|undefined,epoch=0,scheduled=false
  const cache=new Map<string,{src:string;until:number}>(),pending=new Map<string,Pending>(),queue=new Map<string,Pending>()
  function resetIfChanged(){const next=getOwner();if(next!==owner){owner=next;epoch++;cache.clear();pending.forEach(p=>p.resolve(undefined));pending.clear();queue.clear();scheduled=false}return owner}
  function peek(ref:PosterRef){if(!resetIfChanged())return undefined;const key=posterKey(ref),hit=cache.get(key);if(hit&&hit.until>now())return hit.src;cache.delete(key);return undefined}
  function pump(){
    scheduled=false;const uid=resetIfChanged();if(!uid||!queue.size)return
    const currentEpoch=epoch,items=[...queue.entries()].slice(0,POSTER_BATCH_LIMIT)
    for(const [key] of items)queue.delete(key)
    void fetchBatch(uid,items.map(([,p])=>p.ref)).then(raw=>{
      if(resetIfChanged()!==uid||epoch!==currentEpoch)return
      const rows=Array.isArray((raw as any)?.items)?(raw as any).items:[]
      const result=new Map<string,string>()
      for(const row of rows.slice(0,POSTER_BATCH_LIMIT))if(typeof row?.key==='string'&&safePosterData(row.data)&&items.some(([key])=>key===row.key))result.set(row.key,'data:image/webp;base64,'+row.data)
      for(const [key,p] of items){const src=result.get(key);if(src){while(cache.size>=64)cache.delete(cache.keys().next().value!);cache.set(key,{src,until:now()+300_000})}pending.delete(key);p.resolve(src)}
    }).catch(()=>{if(resetIfChanged()!==uid||epoch!==currentEpoch)return;for(const [key,p] of items){pending.delete(key);p.resolve(undefined)}}).finally(()=>{if(resetIfChanged()===uid&&epoch===currentEpoch&&queue.size&&!scheduled){scheduled=true;queueMicrotask(pump)}})
  }
  function get(ref:PosterRef):Promise<string|undefined>{
    if(!resetIfChanged())return Promise.resolve(undefined)
    const hit=peek(ref);if(hit)return Promise.resolve(hit)
    const key=posterKey(ref),old=pending.get(key);if(old)return old.promise
    let resolve!:Pending['resolve'];const promise=new Promise<string|undefined>(r=>{resolve=r});const item={ref,resolve,promise};pending.set(key,item);queue.set(key,item)
    if(!scheduled){scheduled=true;queueMicrotask(pump)}return promise
  }
  return {peek,get,resetIfChanged}
}
