import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"

export const MAX_PROGRESS_PHOTO_BYTES = 4 * 1024 * 1024
export function progressPhotoType(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length < 16 || bytes.length > MAX_PROGRESS_PHOTO_BYTES) return null
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg"
  if (Buffer.from(bytes.subarray(0,8)).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return "image/png"
  if (Buffer.from(bytes.subarray(0,4)).toString() === "RIFF" && Buffer.from(bytes.subarray(8,12)).toString() === "WEBP") return "image/webp"
  return null
}
export function parsePhotoKey(value: string | undefined): Buffer {
  if (!value || !/^[A-Za-z0-9+/]{43}=$/.test(value)) throw new Error("Photo encryption key unavailable")
  const key = Buffer.from(value, "base64")
  if (key.length !== 32) throw new Error("Invalid photo encryption key")
  return key
}
export function sealPhoto(bytes: Uint8Array, key: Buffer, context: string): Buffer {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key, iv)
  cipher.setAAD(Buffer.from(context))
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()])
  return Buffer.concat([Buffer.from("FGP1"), iv, cipher.getAuthTag(), ciphertext])
}
export function openPhoto(bytes: Uint8Array, key: Buffer, context: string): Buffer {
  const input = Buffer.from(bytes)
  if (input.length < 32 || input.length > MAX_PROGRESS_PHOTO_BYTES + 32 || input.subarray(0,4).toString() !== "FGP1") throw new Error("Invalid encrypted photo")
  const decipher = createDecipheriv("aes-256-gcm", key, input.subarray(4,16))
  decipher.setAAD(Buffer.from(context))
  decipher.setAuthTag(input.subarray(16,32))
  return Buffer.concat([decipher.update(input.subarray(32)), decipher.final()])
}
