import type { Firestore } from 'firebase-admin/firestore'
import { LOAD_PROGRESS_DOC, loadProgressContext } from '@/lib/workout-load-progress'
import { measurementToday } from '@/lib/measurement-history'

// UID must come from requireUser; no client-supplied history or global queries.
export async function readLoadProgressContext(db:Firestore|null|undefined,uid:string,fromDate?:string,query?:string) {
  if(!db||!uid)return {status:'unavailable' as const,exercises:[]}
  try {
    const snap=await db.collection('users').doc(uid).collection('workouts').doc(LOAD_PROGRESS_DOC).get()
    return loadProgressContext(snap.data(),measurementToday(),fromDate,query)
  } catch {return {status:'unavailable' as const,exercises:[]}}
}
