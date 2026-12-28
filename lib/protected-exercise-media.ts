import { createDecipheriv } from "node:crypto"
import { readFile } from "node:fs/promises"
import path from "node:path"

export function decryptExerciseAsset(data: Buffer, keyHex: string, fileName: string): Buffer {
  if (!/^[a-f0-9]{64}$/i.test(keyHex) || data.length < 29) throw Error("Invalid media encryption")
  const decipher = createDecipheriv("aes-256-gcm", Buffer.from(keyHex, "hex"), data.subarray(0, 12))
  decipher.setAAD(Buffer.from(fileName))
  decipher.setAuthTag(data.subarray(12, 28))
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()])
}
export async function readProtectedExerciseAsset(id: string, kind: "video" | "poster"): Promise<Buffer> {
  if (!/^\d{4}$/.test(id)) throw Error("Invalid id")
  const fileName = `${id}.${kind === "video" ? "mp4" : "webp"}`
  const data = await readFile(path.join(process.cwd(), "private", "exercises", fileName + ".enc"))
  return decryptExerciseAsset(data, process.env.FITGOAL_EXERCISE_MEDIA_KEY ?? "", fileName)
}
