"use client"

import { useEffect, useRef, useState } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import { Play, X, Film } from "lucide-react"
import { exerciseMediaPaths, findExerciseMedia } from "@/lib/exercise-media"
import styles from "./exercise-video.module.css"

function VideoPlayer({ video, poster, name }: { video: string; poster: string; name: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const player = ref.current
    if (!player) return
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      void player.play().catch(() => { /* Native play control stays available. */ })
    }
    return () => player.pause()
  }, [])

  if (failed) return (
    <div className={styles.videoFallback} role="status">
      <Film size={28} aria-hidden="true" />
      <p>Vídeo indisponível no momento.</p>
    </div>
  )

  return (
    <video
      ref={ref}
      src={video}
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
    />
  )
}

export default function ExerciseVideo({ name }: { name: string }) {
  const [open, setOpen] = useState(false)
  const [posterFailed, setPosterFailed] = useState(false)
  const media = findExerciseMedia(name)
  if (!media) return null
  const { video, poster } = exerciseMediaPaths(media.id)

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button type="button" className={styles.trigger} aria-label={`Ver execução: ${name}`}>
          <span className={styles.thumbnail}>
            {posterFailed ? <Film size={20} aria-hidden="true" /> : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={poster} alt="" width={64} height={64} loading="lazy" decoding="async" onError={() => setPosterFailed(true)} />
            )}
            <span className={styles.play}><Play size={11} fill="currentColor" aria-hidden="true" /></span>
          </span>
          <span className={styles.triggerText}>Ver execução <span>Vídeo 3D</span></span>
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog}>
          <header className={styles.header}>
            <div className={styles.heading}>
              <p className={styles.kicker}>Demonstração do exercício</p>
              <Dialog.Title className={styles.title}>{media.title}</Dialog.Title>
              <Dialog.Description className={styles.equipment}>{media.equipment}</Dialog.Description>
            </div>
            <Dialog.Close className={styles.close} aria-label="Fechar demonstração"><X size={20} /></Dialog.Close>
          </header>
          <div className={styles.stage}>
            {open && <VideoPlayer key={media.id} video={video} poster={poster} name={media.title} />}
          </div>
          <p className={styles.note}>Demonstração ilustrativa. Siga as séries, repetições e orientações da sua ficha.</p>
          <Dialog.Close asChild><button type="button" className={styles.done}>Voltar ao treino</button></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
