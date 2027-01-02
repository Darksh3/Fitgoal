"use client"

import { useEffect, useRef, useState } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import { Play, X, Film, Loader2 } from "lucide-react"
import { auth } from "@/lib/firebaseClient"
import { exerciseDemoSelection, peekExercisePoster, loadExercisePoster } from "@/lib/exercise-poster-client"
import { posterKey } from "@/lib/exercise-poster-contract"
import styles from "./exercise-video.module.css"

async function requestMedia(url: string, signal: AbortSignal, name?: string): Promise<Blob> {
  const session = auth?.currentUser
  if (!session) throw new Error("Entre na sua conta para ver a demonstração.")
  const token = await session.getIdToken()
  const response = await fetch(url, {
    method: name ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(name ? { "Content-Type": "application/json" } : {}) },
    ...(name ? { body: JSON.stringify({ name }) } : {}),
    signal, cache: "no-store",
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(typeof body?.error === "string" ? body.error : "Demonstração indisponível no momento.")
  }
  return response.blob()
}

function useMediaObjectUrl(url: string | undefined, remoteName?: string) {
  const [src, setSrc] = useState<string>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    setSrc(undefined); setError(undefined)
    if (!url) return
    const abort = new AbortController()
    let objectUrl: string | undefined
    void requestMedia(url, abort.signal, remoteName).then(blob => {
      if (abort.signal.aborted) return
      objectUrl = URL.createObjectURL(blob)
      setSrc(objectUrl)
    }).catch(e => {
      if (!abort.signal.aborted) setError(e instanceof Error ? e.message : "Demonstração indisponível.")
    })
    return () => { abort.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [url, remoteName])
  return { src, error }
}

function VideoPlayer({ video, poster, name, remote }: { video: string; poster?: string; name: string; remote?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const { src, error } = useMediaObjectUrl(video, remote ? name : undefined)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const player = ref.current
    if (!player || !src) return
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      void player.play().catch(() => { /* Native play control stays available. */ })
    }
    return () => player.pause()
  }, [src])

  if (error || failed) return (
    <div className={styles.videoFallback} role="status">
      <Film size={28} aria-hidden="true" />
      <p>{error || "Vídeo indisponível no momento."}</p>
    </div>
  )
  if (!src) return (
    <div className={styles.videoFallback} role="status">
      <Loader2 size={25} className="animate-spin" aria-hidden="true" />
      <p>Carregando demonstração…</p>
    </div>
  )
  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      className={`${styles.video}${remote ? " " + styles.remoteVideo : ""}`}
      aria-label={`Demonstração de ${name}`}
      controls
      muted
      loop
      playsInline
      preload="metadata"
      onError={() => setFailed(true)}
      disablePictureInPicture
      controlsList="nodownload"
    />
  )
}
export default function ExerciseVideo({ name, description }: { name: string; description?: string }) {
  const [open, setOpen] = useState(false)
  const [posterFailed, setPosterFailed] = useState(false)
  const {variant,media,zip,paths,ref}=exerciseDemoSelection(name,description)
  const key=ref?posterKey(ref):undefined
  const uid=auth?.currentUser?.uid
  const [posterState,setPosterState]=useState<{uid:string|undefined;key:string|undefined;src?:string}>()
  const warm=peekExercisePoster(ref)
  const poster=warm??(posterState&&posterState.uid===uid&&posterState.key===key?posterState.src:undefined)
  useEffect(()=>{
    let active=true;const abort=new AbortController();let objectUrl:string|undefined
    setPosterFailed(false)
    if(!ref||!uid)return
    void loadExercisePoster(ref).then(async src=>{
      if(!active||auth?.currentUser?.uid!==uid)return
      if(!src&&paths?.poster){try{objectUrl=URL.createObjectURL(await requestMedia(paths.poster,abort.signal));src=objectUrl}catch{return}}
      if(active&&auth?.currentUser?.uid===uid)setPosterState({uid,key,src});else if(objectUrl)URL.revokeObjectURL(objectUrl)
    })
    return()=>{active=false;abort.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)}
  },[key,uid])
  if (!paths) return null
  const title = zip ? (variant ? zip.aliases[0] ?? variant.label : name) : media?.title ?? name

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button type="button" className={styles.trigger} aria-label={`Ver execução: ${name}`}>
          <span className={styles.thumbnail}>
            {!poster || posterFailed ? <Film size={20} aria-hidden="true" /> : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={poster} alt="" width={64} height={64} loading="eager" decoding="async" onError={() => setPosterFailed(true)} />
            )}
            <span className={styles.play}><Play size={11} fill="currentColor" aria-hidden="true" /></span>
          </span>
          <span className={styles.triggerText}>Ver execução <span>{zip ? "Animação · 360p" : "Vídeo 3D"}</span></span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog}>
          <header className={styles.header}>
            <div className={styles.heading}>
              <p className={styles.kicker}>Demonstração do exercício</p>
              <Dialog.Title className={styles.title}>{title}</Dialog.Title>
              <Dialog.Description className={styles.equipment}>{zip ? "Demonstração do catálogo · 360p" : media?.equipment}</Dialog.Description>
            </div>
            <Dialog.Close className={styles.close} aria-label="Fechar demonstração"><X size={20} /></Dialog.Close>
          </header>
          <div className={styles.stage}>
            {open && <VideoPlayer key={zip ? "zip-" + zip.id : media?.id ?? name} video={paths.video} poster={poster} name={title} />}
          </div>
          <p className={styles.note}>{variant?.illustrative ? "A ficha não especificou todos os detalhes; esta é uma variação demonstrativa. " : ""}Demonstração ilustrativa. Siga as séries, repetições e orientações da sua ficha.</p>
          <Dialog.Close asChild><button type="button" className={styles.done}>Voltar ao treino</button></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
