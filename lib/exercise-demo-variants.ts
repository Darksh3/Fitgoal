// Normalize exercise labels, but never substitute a different movement or silently change the plan.
// For underspecified movements, show a named example variation. Explicit equipment/position wins.
export function normalizeDemoName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
}

export type DemoVariant = { label: string; illustrative: boolean }
// undefined = not a generic name; null = generic but contradictory/unsupported, do not guess.
export function resolveDemoVariant(name: string, description = ""): DemoVariant | null | undefined {
  const n = normalizeDemoName(name)
  const d = normalizeDemoName(description)
  const bar = /\b(barra|barbell)\b/.test(d)
  const db = /\b(halter|halteres|dumbbell|dumbbells)\b/.test(d)
  const cable = /\b(polia|cabo|cable)\b/.test(d)
  const machine = /\b(maquina|aparelho|smith)\b/.test(d)
  const seated = /\b(sentado|sentada|sente se|cadeira flexora)\b/.test(d)
  const standing = /\b(em pe|de pe)\b/.test(d)
  const lying = /\b(deitado|deitada|deite se|mesa flexora|decubito ventral)\b/.test(d)
  const body = /\b(peso corporal|peso do corpo|sem peso|sem carga)\b/.test(d)
  const alt = /\b(ou|alternativamente)\b/.test(d)
  const choice = (label: string, illustrative = true): DemoVariant => ({ label, illustrative })
  const weights = Number(bar) + Number(db) + Number(cable) + Number(machine)
  const conflicting = weights > 1 && !alt
  const negatedEquipment = /\bsem (a |o |os |as )?(barra|halter|halteres|polia|cabo|maquina|smith)\b/.test(d)
  switch(n) {
    case "supino reto":
    case "supino inclinado":
    case "supino declinado": {
      if (negatedEquipment || cable || body || /\b(unilateral|pegada fechada|pegada invertida)\b/.test(d)) return null
      if (/\bsmith\b/.test(d)) return n === "supino reto" ? choice("Supino reto no Smith", false) : n === "supino inclinado" ? choice("Supino inclinado no Smith", false) : null
      if (machine || conflicting) return null
      const base = n === "supino reto" ? "Supino reto" : n === "supino inclinado" ? "Supino inclinado" : "Supino declinado"
      return db && !bar ? choice(base + " com halteres", false) : choice(base + " com barra", !bar || alt)
    }
    case "elevacao lateral":
    case "elevacao frontal": {
      if (conflicting || machine || body || /\b(unilateral|banco inclinado|sentado|sentada)\b/.test(d)) return null
      const base = n === "elevacao lateral" ? "Elevação lateral" : "Elevação frontal"
      if (cable) return choice(base + " na polia", false)
      if (bar) return n === "elevacao frontal" ? choice(base + " com barra", false) : null
      return choice(base + " com halteres", !db)
    }
    case "pullover":
      if (conflicting || cable || machine || body) return null
      return choice(bar && !db ? "Pullover com barra" : "Pullover com halteres", !db && !bar || alt)
    case "triceps frances":
      if (machine || body || (seated && standing)) return null
      if (cable) return /\bcorda\b/.test(d) ? choice("Tríceps francês na polia com corda", false) : null
      if (bar && !db) return seated ? choice("Tríceps francês sentado com barra", false) : choice("Tríceps francês em pé com barra", !standing)
      return choice(seated ? "Tríceps francês sentado com halter" : "Tríceps francês em pé com halteres", !db || (!standing && !seated) || alt)
    case "rosca martelo":
      if (cable) return /\bcorda\b/.test(d) ? choice("Rosca martelo na polia com corda", false) : null
      return bar || machine || body || /\b(sentado|sentada|alternad[ao])\b/.test(d) ? null : choice("Rosca martelo com halteres", !db)
    case "encolhimento de ombros":
      if (conflicting || cable || machine || body) return null
      return choice(bar && !db ? "Encolhimento com barra" : "Encolhimento com halteres", !bar && !db || alt)
    case "leg press":
      if (/\b(unilateral|uma perna|vertical|smith)\b/.test(d)) return null
      if (/\bhorizontal\b/.test(d)) return choice("Leg press horizontal", false)
      return choice("Leg press 45 graus", !/\b(45|inclinado)\b/.test(d))
    case "leg curl":
      if (seated && lying || standing || cable || body) return null
      return choice(seated ? "Cadeira flexora" : "Mesa flexora", !seated && !lying)
    case "levantamento terra romeno":
      if (conflicting || cable || machine || body) return null
      return choice(db && !bar ? "Levantamento terra romeno com halteres" : "Levantamento terra romeno com barra", !bar && !db || alt)
    case "elevacao de panturrilha em pe":
    case "panturrilha em pe":
      if (/\b(unilateral|uma perna|leg press)\b/.test(d) || cable || /\bsmith\b/.test(d)) return null
      if (bar) return choice("Panturrilha em pé com barra", false)
      if (db && !body) return choice("Panturrilha em pé com halteres", false)
      if (machine) return choice("Panturrilha em pé na máquina", false)
      return choice("Panturrilha em pé com peso corporal", !body)
    case "elevacao de panturrilha sentado":
    case "elevacao de panturrilha sentada":
    case "panturrilha sentado":
    case "panturrilha sentada":
      if (bar || db || cable || body || /\b(unilateral|uma perna)\b/.test(d)) return null
      return choice("Panturrilha sentada na máquina", !machine)
    case "agachamento bulgaro":
      if (bar || cable || machine || /\bsmith\b/.test(d)) return null
      if (body) return choice("Agachamento búlgaro com peso corporal", false)
      return choice("Agachamento búlgaro com halteres", !db)
    case "desenvolvimento militar":
      if (conflicting || cable || machine || body || /\b(atras|por tras) da cabeca\b/.test(d)) return null
      if (db) return choice(seated ? "Desenvolvimento sentado com halteres" : "Desenvolvimento em pé com halteres", !seated && !standing)
      return choice(seated ? "Desenvolvimento sentado com barra" : "Desenvolvimento militar em pé com barra", !seated && !standing)
    case "rosca scott":
      if (cable || machine || body || conflicting) return null
      if (db) return choice("Rosca Scott com halteres", false)
      if (/\b(barra w|barra ez)\b/.test(d)) return choice(/\bpegada fechada\b/.test(d) ? "Rosca Scott barra W pegada fechada" : "Rosca Scott com barra W", false)
      return choice("Rosca Scott com barra reta", !/\bbarra reta\b/.test(d))
    case "elevacao de quadril":
      if (cable || db || machine || /\bbanco\b/.test(d)) return null
      return choice(bar ? "Elevação de quadril no chão com barra" : "Elevação de quadril no chão sem peso", !bar && !body)
    case "puxada na barra fixa":
    case "barra fixa":
      if (/\b(assistid[ao]|elastico|graviton)\b/.test(d)) return choice("Barra fixa assistida", false)
      if (/\bpegada supinada\b/.test(d)) return choice("Barra fixa supinada", false)
      if (/\bpegada neutra\b/.test(d)) return choice("Barra fixa neutra", false)
      if (/\bpegada aberta\b/.test(d)) return choice("Barra fixa com pegada aberta", false)
      return choice("Barra fixa pronada", !/\bpronada\b/.test(d))
    case "puxada na polia alta":
    case "puxada alta":
      if (/\b(atras|por tras) da cabeca\b/.test(d)) return null
      if (/\bsupinad[ao]\b/.test(d)) return choice("Puxada na polia com pegada supinada", false)
      if (/\b(triangulo|barra v)\b/.test(d)) return choice("Puxada na polia com triângulo", false)
      if (/\b(neutr[ao]|unilateral|um braco)\b/.test(d)) return null
      return choice("Puxada frontal na polia alta", !/\b(pronada|aberta)\b/.test(d))
    case "triceps na polia baixa":
      // The low-pulley overhead extension and high-pulley pushdown are not interchangeable.
      return /\b(acima da cabeca|atras da cabeca|por cima da cabeca)\b/.test(d) && /\bcorda\b/.test(d)
        ? choice("Tríceps francês na polia com corda", false) : null
    default: return undefined
  }
}
