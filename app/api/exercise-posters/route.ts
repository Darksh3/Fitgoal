import { requireUser } from '@/lib/require-user'
import { exerciseMedia } from '@/lib/exercise-media'
import { readProtectedExerciseAsset } from '@/lib/protected-exercise-media'
import { hasHostedZipMedia,readHostedZipMedia } from '@/lib/zip-hosted-media'
import { isZipMediaEnabled } from '@/lib/zip-media-release'
import {parsePosterRefs,posterKey,POSTER_MAX_BYTES} from '@/lib/exercise-poster-contract'

export const runtime='nodejs'
export const dynamic='force-dynamic'
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
const local=new Set(exerciseMedia.map(e=>e.id))
const error=(msg:string,status:number)=>Response.json({error:msg},{status,headers})
export async function POST(req:Request){
  const identity=await requireUser(req)
  if(identity instanceof Response)return identity
  if(Number(req.headers.get('content-length')||0)>2048)return error('Solicitação inválida.',400)
  let refs
  try{const raw=await req.text();if(raw.length>2048)return error('Solicitação inválida.',400);const body=JSON.parse(raw);refs=parsePosterRefs(body?.items)}catch{return error('Solicitação inválida.',400)}
  if(!refs)return error('Solicitação inválida.',400)
  const zipEnabled=isZipMediaEnabled(process.env.VERCEL_ENV,process.env.NEXT_PUBLIC_FITGOAL_ZIP_PREVIEW,process.env.NEXT_PUBLIC_FITGOAL_ZIP_ENABLED)
  const valid=refs.filter(r=>r.source==='zip'?zipEnabled&&hasHostedZipMedia(r.id):local.has(r.id))
  const items=await Promise.all(valid.map(async r=>{
    try{
      const bytes=r.source==='zip'?await readHostedZipMedia(r.id,'poster'):await readProtectedExerciseAsset(r.id,'poster')
      if(!bytes.length||bytes.length>POSTER_MAX_BYTES||bytes.subarray(0,4).toString()!=='RIFF'||bytes.subarray(8,12).toString()!=='WEBP')return null
      return {key:posterKey(r),data:bytes.toString('base64')}
    }catch{return null}
  }))
  return Response.json({items:items.filter(Boolean)},{headers})
}
