// Only exact, curated aliases are matched. Never infer a video from a muscle group or a substring.
type ExerciseMedia = {
  id: string
  title: string
  equipment: string
  aliases: readonly string[]
}
export const exerciseMedia: readonly ExerciseMedia[] = [
  { id: "0028", title: "Mesa flexora", equipment: "Máquina", aliases: ["mesa flexora", "flexora deitada", "flexão de pernas deitado", "leg curl deitado", "lying leg curl", "lever lying leg curl"] },
  { id: "0036", title: "Rosca direta com halteres", equipment: "Halteres", aliases: ["rosca direta com halteres", "rosca bíceps com halteres", "rosca de bíceps com halteres", "rosca simultânea com halteres", "dumbbell biceps curl", "dumbbell curl", "standing dumbbell curl"] },
  { id: "0085", title: "Agachamento frontal · pegada clean", equipment: "Barra", aliases: ["agachamento frontal", "agachamento frontal com barra", "agachamento frontal pegada clean", "agachamento frontal com pegada clean", "front squat", "barbell front squat", "barbell clean-grip front squat"] },
  { id: "0151", title: "Supino sentado na máquina", equipment: "Máquina", aliases: ["supino máquina", "supino na máquina", "supino sentado na máquina", "supino reto máquina", "supino reto na máquina", "chest press", "machine chest press", "lever chest press"] },
  { id: "0154", title: "Elevação lateral unilateral no banco inclinado", equipment: "Halter e banco inclinado", aliases: ["elevação lateral unilateral no banco inclinado", "elevação lateral unilateral banco inclinado", "elevação lateral unilateral com halter no banco inclinado", "dumbbell incline one arm lateral raise", "incline one arm lateral raise"] },
  { id: "0168", title: "Cadeira extensora", equipment: "Máquina", aliases: ["cadeira extensora", "extensora", "extensão de pernas na máquina", "extensão de joelhos na máquina", "leg extension", "lever leg extension"] },
  { id: "0194", title: "Flexão fechada com joelhos apoiados", equipment: "Peso corporal", aliases: ["flexão fechada com joelhos apoiados", "flexão fechada de joelhos", "flexão fechada com apoio dos joelhos", "close-grip push-up (on knees)", "close grip push up on knees"] },
  { id: "0211", title: "Flexão nórdica", equipment: "Banco de apoio", aliases: ["flexão nórdica", "rosca nórdica", "nordic hamstring curl", "nordic curl"] },
  { id: "0262", title: "Mergulho nas paralelas · tríceps", equipment: "Barras paralelas", aliases: ["mergulho nas paralelas", "mergulho em barras paralelas", "tríceps nas paralelas", "tríceps paralelas", "mergulho tríceps nas paralelas", "triceps dip", "parallel bar dip"] },
]
export function normalizeExerciseMediaName(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim()
}
const index = new Map<string, ExerciseMedia>()
for (const entry of exerciseMedia) {
  for (const alias of entry.aliases) index.set(normalizeExerciseMediaName(alias), entry)
}
export function findExerciseMedia(name: string | undefined): ExerciseMedia | undefined {
  return typeof name === "string" ? index.get(normalizeExerciseMediaName(name)) : undefined
}
export function exerciseMediaPaths(id: string) {
  return { video: `/api/exercise-media?id=${id}&kind=video`, poster: `/api/exercise-media?id=${id}&kind=poster` }
}
