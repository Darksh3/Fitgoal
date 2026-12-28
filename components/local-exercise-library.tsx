"use client"

import { useEffect, useRef, useState } from "react"
import { FileArchive, Loader2 } from "lucide-react"
import { openExerciseZip, type ZipExerciseArchive } from "@/lib/local-exercise-zip"
import styles from "./exercise-video.module.css"

export function LocalExerciseLibrary({ archive, onChange, exerciseNames }: {
  archive: ZipExerciseArchive | null
  onChange: (value: ZipExerciseArchive | null) => void
  exerciseNames: string[]
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const generation = useRef(0)
  useEffect(() => () => { generation.current++ }, [])

  async function select(file?: File) {
    if (!file) return
    const current = ++generation.current
    setError("")
    setBusy(true)
    try {
      const next = await openExerciseZip(file)
      if (current === generation.current) onChange(next)
    } catch {
      if (current === generation.current) {
        setError("Não foi possível abrir o ZIP. Selecione o arquivo original e tente novamente em um navegador atualizado.")
      }
    } finally {
      if (current === generation.current) setBusy(false)
    }
  }

  const matched = archive ? exerciseNames.filter(n => archive.find(n)).length : 0
  return (
    <section className={styles.localLibrary} aria-label="Biblioteca de demonstrações ZIP">
      <div className={styles.localLibraryIcon}><FileArchive size={20} aria-hidden="true" /></div>
      <div className={styles.localLibraryDetails}>
        <h2>Biblioteca ZIP · teste privado</h2>
        <p>{archive ? `${archive.count.toLocaleString("pt-BR")} GIFs no catálogo · ${matched} de ${exerciseNames.length} exercícios distintos da ficha identificados.` : "Selecione o ZIP de exercícios para visualizar GIFs compatíveis com a sua ficha, sem consumir a API."}</p>
        <p>O arquivo fica somente neste navegador. A seleção será esquecida ao sair da página.</p>
        {error && <p role="alert" className={styles.localLibraryError}>{error}</p>}
      </div>
      <div className={styles.localLibraryActions}>
        <input ref={input} type="file" accept=".zip,application/zip" hidden onChange={e => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ""
          void select(file)
        }} />
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className={styles.localLibraryButton}>
          {busy && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
          {busy ? "Abrindo catálogo…" : archive ? "Trocar ZIP" : "Selecionar ZIP"}
        </button>
        {archive && <button type="button" disabled={busy} className={styles.localLibraryRemove} onClick={() => { generation.current++; setError(""); onChange(null) }}>Remover</button>}
      </div>
    </section>
  )
}
