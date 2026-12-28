import test from "node:test"
import assert from "node:assert/strict"
import { PROFILE_PHOTO_MAX_LENGTH, PROFILE_PHOTO_MAX_FILE_BYTES, readProfilePhoto, profilePhotoFileError, squareProfileCrop, prepareProfilePhoto } from "../lib/profile-photo.ts"

const specimen = "data:image/jpeg;base64,/9j/4AAQSkZJRg=="

test("profile thumbnails accept only bounded JPEG data URLs; legacy or missing photos use the initial", () => {
  for (const value of [undefined, null, "", {}, "https://example.test/photo.jpg", "data:image/svg+xml;base64,AAAA", "data:image/jpeg;base64,AAAA", specimen + "!"]) assert.equal(readProfilePhoto(value), null)
  assert.equal(readProfilePhoto(specimen), specimen)
  assert.equal(readProfilePhoto("data:image/jpeg;base64,/9j/" + "A".repeat(PROFILE_PHOTO_MAX_LENGTH)), null)
})

test("profile photo file types and upload sizes are checked", () => {
  for (const type of ["image/jpeg","image/png","image/webp"]) assert.equal(profilePhotoFileError({type,size:100}), null)
  for (const type of ["image/svg+xml","text/html","application/pdf",""]) assert.ok(profilePhotoFileError({type,size:100}))
  assert.ok(profilePhotoFileError({type:"image/jpeg",size:0}))
  assert.ok(profilePhotoFileError({type:"image/jpeg",size:PROFILE_PHOTO_MAX_FILE_BYTES+1}))
})

test("portrait and landscape photos crop centrally without distortion", () => {
  assert.deepEqual(squareProfileCrop(300,500), {x:0,y:100,side:300})
  assert.deepEqual(squareProfileCrop(500,300), {x:100,y:0,side:300})
  assert.deepEqual(squareProfileCrop(200,200), {x:0,y:0,side:200})
  for (const dimensions of [[0,200],[200,Infinity],[10000,10000]]) assert.throws(() => squareProfileCrop(...dimensions))
})

test("thumbnail compression retries bounded JPEG output and releases object URLs", async () => {
  const originalImage = globalThis.Image
  const originalDocument = globalThis.document
  const originalCreate = URL.createObjectURL
  const originalRevoke = URL.revokeObjectURL
  const calls = []
  let failDecode = false
  URL.createObjectURL = () => "blob:synthetic"
  URL.revokeObjectURL = url => calls.push(["revoke",url])
  globalThis.Image = class {
    naturalWidth=500
    naturalHeight=300
    set src(value) { queueMicrotask(() => failDecode ? this.onerror() : this.onload()) }
  }
  globalThis.document = {createElement: () => ({
    width:0,height:0,
    getContext:()=>({fillRect(){}, drawImage(...args){calls.push(["draw",...args.slice(1)])}}),
    toDataURL(type, quality){calls.push(["encode",this.width,quality,type]);return quality===0.82 ? "data:image/jpeg;base64,/9j/"+"A".repeat(PROFILE_PHOTO_MAX_LENGTH) : specimen}
  })}
  try {
    assert.equal(await prepareProfilePhoto({type:"image/png",size:300}),specimen)
    assert.deepEqual(calls.filter(c=>c[0]==="encode"), [["encode",192,0.82,"image/jpeg"],["encode",192,0.65,"image/jpeg"]])
    assert.deepEqual(calls[0],["draw",100,0,300,300,0,0,192,192])
    assert.deepEqual(calls.at(-1),["revoke","blob:synthetic"])
    failDecode=true
    await assert.rejects(prepareProfilePhoto({type:"image/jpeg",size:300}),/abrir a imagem/)
    assert.deepEqual(calls.at(-1),["revoke","blob:synthetic"])
  } finally {
    globalThis.Image=originalImage
    globalThis.document=originalDocument
    URL.createObjectURL=originalCreate
    URL.revokeObjectURL=originalRevoke
  }
})
