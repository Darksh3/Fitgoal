// Small, non-public profile thumbnails; never reuse body-analysis photos.
export const PROFILE_PHOTO_MAX_LENGTH = 40_000
export const PROFILE_PHOTO_MAX_FILE_BYTES = 10 * 1024 * 1024
const PHOTO_PREFIX = "data:image/jpeg;base64,"
const SUPPORTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"])

export function readProfilePhoto(value: unknown): string | null {
  if (typeof value !== "string" || value.length > PROFILE_PHOTO_MAX_LENGTH || !value.startsWith(PHOTO_PREFIX)) return null
  const payload = value.slice(PHOTO_PREFIX.length)
  return payload.startsWith("/9j/") && payload.length > 8 && payload.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(payload) ? value : null
}

export function profilePhotoFileError(file: { type: string; size: number }): string | null {
  if (!SUPPORTED_TYPES.has(file.type)) return "Escolha uma foto JPG, PNG ou WebP."
  if (file.size <= 0 || file.size > PROFILE_PHOTO_MAX_FILE_BYTES) return "Escolha uma foto com até 10 MB."
  return null
}

export function squareProfileCrop(width: number, height: number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 || width * height > 40_000_000) {
    throw new Error("A imagem é inválida ou muito grande. Escolha outra foto.")
  }
  const side = Math.min(width, height)
  return { x: (width - side) / 2, y: (height - side) / 2, side }
}

export async function prepareProfilePhoto(file: File): Promise<string> {
  const fileError = profilePhotoFileError(file)
  if (fileError) throw new Error(fileError)
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error("Não foi possível abrir a imagem. Escolha outra foto."))
      image.src = url
    })
    const { x, y, side } = squareProfileCrop(image.naturalWidth, image.naturalHeight)
    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d")
    if (!context) throw new Error("Não foi possível preparar a foto neste dispositivo.")
    for (const [size, quality] of [[192, 0.82], [192, 0.65], [128, 0.75], [96, 0.65]]) {
      canvas.width = size
      canvas.height = size
      context.fillStyle = "#ffffff"
      context.fillRect(0, 0, size, size)
      context.drawImage(image, x, y, side, side, 0, 0, size, size)
      const photo = readProfilePhoto(canvas.toDataURL("image/jpeg", quality))
      if (photo) return photo
    }
    throw new Error("Não foi possível reduzir a foto. Escolha outra imagem.")
  } finally {
    URL.revokeObjectURL(url)
  }
}
