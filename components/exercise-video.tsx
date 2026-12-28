"use client"

import { useEffect, useRef, useState } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import { Play, X, Film, Loader2 } from "lucide-react"
import { auth } from "@/lib/firebaseClient"
import { exerciseMediaPaths, findExerciseMedia } from "@/lib/exercise-media"
import type { ZipExercise, ZipExerciseArchive } from "@/lib/local-exercise-zip"
import styles from "./exercise-video.module.css"

async function requestMedia(url: string, signal: AbortSignal): Promise<Blob> {
  const session = auth?.currentUser
  if (!session) throw new Error("Entre na sua conta para ver a demonstração.")
  const token = await session.getIdToken()
  const response = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
    signal, cache: "no-store",
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(typeof body?.error === "string" ? body.error : "Demonstração indisponível no momento.")
  }
  return response.blob()
}

function useMediaObjectUrl(url: string | undefined) {
  const [src, setSrc] = useState<string>()
  const [error, setError] = useState<string>()
  useEffect(() => {
    setSrc(undefined); setError(undefined)
    if (!url) return
    const abort = new AbortController()
    let objectUrl: string | undefined
    void requestMedia(url, abort.signal).then(blob => {
      if (abort.signal.aborted) return
      objectUrl = URL.createObjectURL(blob)
      setSrc(objectUrl)
    }).catch(e => {
      if (!abort.signal.aborted) setError(e instanceof Error ? e.message : "Demonstração indisponível.")
    })
    return () => { abort.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [url])
  return { src, error }
}

function VideoPlayer({ video, poster, name }: { video: string; poster?: string; name: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const { src, error } = useMediaObjectUrl(video)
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
      className={styles.video}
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
function GifPlayer({ archive, entry, title }: { archive: ZipExerciseArchive; entry: ZipExercise; title: string }) {
  const [src, setSrc] = useState<string>()
  const [error, setError] = useState(false)
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) setShow(true)
  }, [])
  useEffect(() => {
    setSrc(undefined)
    setError(false)
    if (!show) return
    let active = true, url: string | undefined
    void archive.readGif(entry).then(blob => {
      if (!active) return
      url = URL.createObjectURL(blob)
      setSrc(url)
    }).catch(() => { if (active) setError(true) })
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [archive, entry, show])
  return (
    <div>
      {error ? <div className={styles.videoFallback} role="status"><Film size={28} aria-hidden="true" /><p>GIF indisponível neste ZIP.</p></div> :
        !show ? <div className={styles.videoFallback}><Film size={28} aria-hidden="true" /><p>Animação oculta</p></div> :
        !src ? <div className={styles.videoFallback} role="status"><Loader2 size={25} className="animate-spin" aria-hidden="true" /><p>Abrindo GIF local…</p></div> :
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.video} src={src} alt={`Demonstração de ${title}`} onError={() => setError(true)} />}
      <button type="button" onClick={() => setShow(v => !v)} className={styles.gifControl}>{show ? "Ocultar animação" : "Exibir animação"}</button>
    </div>
  )
}
export default function ExerciseVideo({ name, archive }: { name: string; archive?: ZipExerciseArchive | null }) {
  const [open, setOpen] = useState(false)
  const [posterFailed, setPosterFailed] = useState(false)
  const media = findExerciseMedia(name)
  const zipEntry = archive?.find(name)
  const paths = media && !zipEntry ? exerciseMediaPaths(media.id) : undefined
  const { src: poster } = useMediaObjectUrl(paths?.poster)
  if (!media && !zipEntry) return null
  const title = zipEntry ? name : media?.title ?? name

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button type="button" className={styles.trigger} aria-label={`Ver execução: ${name}`}>
          <span className={styles.thumbnail}>
            {!poster || posterFailed ? <Film size={20} aria-hidden="true" /> : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={poster} alt="" width={64} height={64} loading="lazy" decoding="async" onError={() => setPosterFailed(true)} />
            )}
            <span className={styles.play}><Play size={11} fill="currentColor" aria-hidden="true" /></span>
          </span>
          <span className={styles.triggerText}>Ver execução <span>{zipEntry ? "GIF · ZIP local" : "Vídeo 3D"}</span></span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog}>
          <header className={styles.header}>
            <div className={styles.heading}>
              <p className={styles.kicker}>Demonstração do exercício</p>
              <Dialog.Title className={styles.title}>{title}</Dialog.Title>
              <Dialog.Description className={styles.equipment}>{zipEntry ? `Catálogo ZIP · ${zipEntry.name} (#${zipEntry.id})` : media?.equipment}</Dialog.Description>
            </div>
            <Dialog.Close className={styles.close} aria-label="Fechar demonstração"><X size={20} /></Dialog.Close>
          </header>
          <div className={styles.stage}>
            {open && (zipEntry && archive ? <GifPlayer key={zipEntry.id} archive={archive} entry={zipEntry} title={title} /> : paths ? <VideoPlayer key={media?.id ?? name} video={paths.video} poster={poster} name={title} /> : null)}
          </div>
          <p className={styles.note}>Demonstração ilustrativa. Siga as séries, repetições e orientações da sua ficha.</p>
          <Dialog.Close asChild><button type="button" className={styles.done}>Voltar ao treino</button></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
