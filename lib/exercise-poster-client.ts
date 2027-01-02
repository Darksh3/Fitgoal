'use client'
import { onAuthStateChanged } from 'firebase/auth'
import {auth} from '@/lib/firebaseClient'
import {createPosterCache} from '@/lib/exercise-poster-cache'
import {exerciseMediaPaths,findExerciseMedia} from '@/lib/exercise-media'
import {resolveDemoVariant} from '@/lib/exercise-demo-variants'
import {findHostedZipExercise,hostedZipPaths} from '@/lib/zip-hosted-catalog'
import type {PosterRef} from '@/lib/exercise-poster-contract'

export function exerciseDemoSelection(name:string,description?:string){
  const variant=resolveDemoVariant(name,description)
  const media=variant===null?undefined:findExerciseMedia(variant?.label??name)
  const zip=(process.env.NEXT_PUBLIC_FITGOAL_ZIP_PREVIEW==='true'||process.env.NEXT_PUBLIC_FITGOAL_ZIP_ENABLED==='true')?findHostedZipExercise(name,description):undefined
  const paths=zip?hostedZipPaths(zip.id):media?exerciseMediaPaths(media.id):undefined
  const ref:PosterRef|undefined=zip?{source:'zip',id:zip.id}:media?{source:'local',id:media.id}:undefined
  return {variant,media,zip,paths,ref}
}
const cache=createPosterCache(()=>auth?.currentUser?.uid,async(uid,items)=>{
  const session=auth?.currentUser;if(!session||session.uid!==uid)throw Error('Sessão alterada')
  const token=await session.getIdToken();if(auth?.currentUser?.uid!==uid)throw Error('Sessão alterada')
  const response=await fetch('/api/exercise-posters',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({items}),cache:'no-store'})
  if(!response.ok)throw Error('Prévia indisponível')
  return response.json()
})
if(typeof window!=="undefined"&&auth)onAuthStateChanged(auth,()=>{cache.resetIfChanged()})
export const peekExercisePoster=(ref:PosterRef|undefined)=>ref?cache.peek(ref):undefined
export const loadExercisePoster=(ref:PosterRef|undefined)=>ref?cache.get(ref):Promise.resolve(undefined)
export function preloadExercisePosters(exercises:readonly {name?:string;description?:string}[]|undefined){
  // Warm one ficha only, never all plans or any videos.
  for(const exercise of (exercises??[]).slice(0,12)){if(typeof exercise.name!=='string')continue;const {ref}=exerciseDemoSelection(exercise.name,exercise.description);if(ref)void cache.get(ref)}
}
