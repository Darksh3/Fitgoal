"use client"

import { useRef, useState, type ChangeEvent } from "react"
import { Camera, ChevronRight, X, User, Trash2 } from "lucide-react"
import { auth, db } from "@/lib/firebaseClient"
import { doc, updateDoc, deleteField } from "firebase/firestore"
import { prepareProfilePhoto, readProfilePhoto } from "@/lib/profile-photo"
import styles from "../app/dashboard/premium-dashboard.module.css"

type Props = {
  uid: string | null
  initial: string
  name: string
  photo: string | null
  onPhotoChange: (photo: string | null) => void
  onOpenData: () => void
}

export default function ProfilePhoto({ uid, initial, name, photo, onPhotoChange, onOpenData }: Props) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const busyRef = useRef(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null)
  const safePhoto = readProfilePhoto(photo)
  const shownPhoto = safePhoto !== failedPhoto ? safePhoto : null

  const close = () => {
    if (!busyRef.current) dialogRef.current?.close()
  }

  const open = () => {
    if (!uid) { onOpenData(); return }
    setError("")
    dialogRef.current?.showModal()
  }

  const save = async (file: File | null) => {
    if (!uid || !db || auth.currentUser?.uid !== uid || busyRef.current) return
    busyRef.current = true
    setSaving(true)
    setError("")
    try {
      const nextPhoto = file ? await prepareProfilePhoto(file) : null
      if (auth.currentUser?.uid !== uid) return
      // Only change the authenticated user's optional profile field. No public
      // blob, no new user record, and no changes to plans or entitlements.
      await updateDoc(doc(db, "users", uid), { profilePhoto: nextPhoto ?? deleteField() })
      if (auth.currentUser?.uid !== uid) return
      setFailedPhoto(null)
      onPhotoChange(nextPhoto)
    } catch (err) {
      if (auth.currentUser?.uid !== uid) return
      setError(err instanceof Error && !(err as { code?: string }).code ? err.message : "Não foi possível salvar a foto. Tente novamente.")
    } finally {
      busyRef.current = false
      setSaving(false)
    }
  }

  const selectFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ""
    if (file) void save(file)
  }
  const avatar = () => shownPhoto
    // The only accepted source is a bounded JPEG data URL from the owner's record.
    ? <img src={shownPhoto} alt="" onError={() => setFailedPhoto(shownPhoto)} />
    : initial

  return (
    <>
      <button ref={buttonRef} type="button" className={styles.profileButton} aria-label={uid ? "Foto do perfil e meus dados" : "Abrir meus dados"} aria-haspopup={uid ? "dialog" : undefined} onClick={open}>
        <span className={styles.avatar} aria-hidden="true">{avatar()}</span>
        <span className={styles.profileName}>{name}</span><ChevronRight size={16} aria-hidden="true" />
      </button>
      {uid && <dialog ref={dialogRef} className={styles.profileDialog} aria-labelledby="profile-photo-title"
        onCancel={event => { if (busyRef.current) event.preventDefault() }}
        onClose={() => buttonRef.current?.focus()}
        onClick={event => {
          if (event.target !== event.currentTarget) return
          const rect = event.currentTarget.getBoundingClientRect()
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close()
        }}>
        <div className={styles.profileDialogHead}>
          <h2 id="profile-photo-title">Meu perfil</h2>
          <button type="button" className={styles.profileClose} disabled={saving} aria-label="Fechar" onClick={close}><X size={20} /></button>
        </div>
        <div className={styles.profileDialogIdentity}>
          <span className={`${styles.avatar} ${styles.profileAvatarLarge}`} aria-hidden="true">{avatar()}</span>
          <strong>{name}</strong>
        </div>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={selectFile} />
        <button type="button" className={`${styles.profileDialogAction} ${styles.profilePhotoPrimary}`} disabled={saving} onClick={() => fileRef.current?.click()}>
          <Camera size={18} aria-hidden="true" />{saving ? "Salvando..." : photo ? "Alterar foto" : "Adicionar foto"}
        </button>
        {photo && <button type="button" className={styles.profileDialogAction} disabled={saving} onClick={() => void save(null)}>
          <Trash2 size={18} aria-hidden="true" /> Remover foto
        </button>}
        {error && <p role="alert" className={styles.profilePhotoError}>{error}</p>}
        <button type="button" className={styles.profileDialogAction} disabled={saving} onClick={() => { close(); onOpenData() }}>
          <User size={18} aria-hidden="true" /> Meus dados <ChevronRight size={16} aria-hidden="true" />
        </button>
      </dialog>}
    </>
  )
}
