import { redirect } from "next/navigation"
import AuthForm from "./auth-form"

// Canonical login URL. Legacy Firebase continuation URLs and any other
// auth query modes still render the same form instead of discarding data.
export default async function LegacyAuthPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
  const params=await searchParams
  if(Object.keys(params).length===0||(params.mode==="login"&&Object.keys(params).length===1))redirect("/login")
  return <AuthForm/>
}
