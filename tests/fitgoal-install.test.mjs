import {test} from "node:test"
import assert from "node:assert/strict"
import manifest from "../app/manifest.ts"

test("FitGoal install manifest uses app scope and branded local icons",()=>{
 const m=manifest()
 assert.equal(m.name,"FitGoal")
 assert.equal(m.start_url,"/dashboard")
 assert.equal(m.scope,"/")
 assert.equal(m.display,"standalone")
 assert.equal(m.lang,"pt-BR")
 assert.ok(m.icons.some(i=>i.sizes==="192x192"))
 assert.ok(m.icons.some(i=>i.sizes==="512x512"&&i.purpose==="maskable"))
 assert.ok(m.icons.every(i=>i.src.startsWith("/fitgoal-icon/")&&i.type==="image/png"))
})
