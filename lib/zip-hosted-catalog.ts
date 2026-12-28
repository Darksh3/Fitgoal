import { resolveDemoVariant } from "./exercise-demo-variants"

const catalog = [
  {
    "id": "0025",
    "name": "barbell bench press",
    "equipment": "barbell",
    "aliases": [
      "supino reto com barra",
      "supino reto barra"
    ]
  },
  {
    "id": "0289",
    "name": "dumbbell bench press",
    "equipment": "dumbbell",
    "aliases": [
      "supino reto com halteres",
      "supino reto halteres"
    ]
  },
  {
    "id": "0047",
    "name": "barbell incline bench press",
    "equipment": "barbell",
    "aliases": [
      "supino inclinado com barra",
      "supino inclinado barra"
    ]
  },
  {
    "id": "0314",
    "name": "dumbbell incline bench press",
    "equipment": "dumbbell",
    "aliases": [
      "supino inclinado com halteres",
      "supino inclinado halteres"
    ]
  },
  {
    "id": "0033",
    "name": "barbell decline bench press",
    "equipment": "barbell",
    "aliases": [
      "supino declinado com barra",
      "supino declinado barra"
    ]
  },
  {
    "id": "0301",
    "name": "dumbbell decline bench press",
    "equipment": "dumbbell",
    "aliases": [
      "supino declinado com halteres"
    ]
  },
  {
    "id": "0030",
    "name": "barbell close-grip bench press",
    "equipment": "barbell",
    "aliases": [
      "supino fechado com barra"
    ]
  },
  {
    "id": "0748",
    "name": "smith bench press",
    "equipment": "smith machine",
    "aliases": [
      "supino reto no smith",
      "supino reto na máquina smith"
    ]
  },
  {
    "id": "0757",
    "name": "smith incline bench press",
    "equipment": "smith machine",
    "aliases": [
      "supino inclinado no smith"
    ]
  },
  {
    "id": "0308",
    "name": "dumbbell fly",
    "equipment": "dumbbell",
    "aliases": [
      "crucifixo reto com halteres",
      "crucifixo reto halteres",
      "crucifixo com halteres"
    ]
  },
  {
    "id": "0319",
    "name": "dumbbell incline fly",
    "equipment": "dumbbell",
    "aliases": [
      "crucifixo inclinado com halteres"
    ]
  },
  {
    "id": "0302",
    "name": "dumbbell decline fly",
    "equipment": "dumbbell",
    "aliases": [
      "crucifixo declinado com halteres"
    ]
  },
  {
    "id": "0596",
    "name": "lever seated fly",
    "equipment": "leverage machine",
    "aliases": [
      "peck deck",
      "pec deck",
      "voador peitoral"
    ]
  },
  {
    "id": "0227",
    "name": "cable standing fly",
    "equipment": "cable",
    "aliases": [
      "crucifixo em pé na polia",
      "crossover em pé na polia",
      "cross over",
      "crossover",
      "cross over na polia",
      "crossover na polia"
    ]
  },
  {
    "id": "0027",
    "name": "barbell bent over row",
    "equipment": "barbell",
    "aliases": [
      "remada curvada com barra",
      "remada curvada barra"
    ]
  },
  {
    "id": "0292",
    "name": "dumbbell one arm bent-over row",
    "equipment": "dumbbell",
    "aliases": [
      "remada curvada unilateral com halter",
      "remada curvada unilateral com halteres",
      "remada unilateral com halter",
      "remada unilateral com halteres"
    ]
  },
  {
    "id": "0293",
    "name": "dumbbell bent over row",
    "equipment": "dumbbell",
    "aliases": [
      "remada curvada com halteres"
    ]
  },
  {
    "id": "0861",
    "name": "cable seated row",
    "equipment": "cable",
    "aliases": [
      "remada sentada na polia"
    ]
  },
  {
    "id": "0180",
    "name": "cable low seated row",
    "equipment": "cable",
    "aliases": [
      "remada baixa na polia",
      "remada baixa na polia sentada"
    ]
  },
  {
    "id": "0606",
    "name": "lever t bar row",
    "equipment": "leverage machine",
    "aliases": [
      "remada cavalinho na máquina",
      "remada t na máquina"
    ]
  },
  {
    "id": "3017",
    "name": "barbell pendlay row",
    "equipment": "barbell",
    "aliases": [
      "remada pendlay com barra"
    ]
  },
  {
    "id": "0245",
    "name": "cable underhand pulldown",
    "equipment": "cable",
    "aliases": [
      "puxada na polia com pegada supinada",
      "puxada alta supinada na polia"
    ]
  },
  {
    "id": "2616",
    "name": "cable lateral pulldown with v-bar",
    "equipment": "cable",
    "aliases": [
      "puxada na polia com triângulo"
    ]
  },
  {
    "id": "0652",
    "name": "pull-up",
    "equipment": "body weight",
    "aliases": [
      "barra fixa pronada",
      "barra fixa",
      "barra fixa pegada pronada",
      "puxada na barra fixa"
    ]
  },
  {
    "id": "1429",
    "name": "wide grip pull-up",
    "equipment": "body weight",
    "aliases": [
      "barra fixa com pegada aberta",
      "barra fixa pronada aberta"
    ]
  },
  {
    "id": "1326",
    "name": "chin-up",
    "equipment": "body weight",
    "aliases": [
      "barra fixa supinada",
      "barra fixa com pegada supinada"
    ]
  },
  {
    "id": "0651",
    "name": "pull up (neutral grip)",
    "equipment": "body weight",
    "aliases": [
      "barra fixa neutra",
      "barra fixa com pegada neutra"
    ]
  },
  {
    "id": "0017",
    "name": "assisted pull-up",
    "equipment": "leverage machine",
    "aliases": [
      "barra fixa assistida"
    ]
  },
  {
    "id": "0334",
    "name": "dumbbell lateral raise",
    "equipment": "dumbbell",
    "aliases": [
      "elevação lateral com halteres",
      "elevação lateral halteres"
    ]
  },
  {
    "id": "0178",
    "name": "cable lateral raise",
    "equipment": "cable",
    "aliases": [
      "elevação lateral na polia"
    ]
  },
  {
    "id": "0323",
    "name": "dumbbell incline one arm lateral raise",
    "equipment": "dumbbell",
    "aliases": [
      "elevação lateral unilateral no banco inclinado",
      "elevação lateral unilateral banco inclinado",
      "elevação lateral unilateral com halter no banco inclinado"
    ]
  },
  {
    "id": "0310",
    "name": "dumbbell front raise",
    "equipment": "dumbbell",
    "aliases": [
      "elevação frontal com halteres",
      "elevação frontal halteres"
    ]
  },
  {
    "id": "0041",
    "name": "barbell front raise",
    "equipment": "barbell",
    "aliases": [
      "elevação frontal com barra"
    ]
  },
  {
    "id": "0162",
    "name": "cable front raise",
    "equipment": "cable",
    "aliases": [
      "elevação frontal na polia"
    ]
  },
  {
    "id": "0405",
    "name": "dumbbell seated shoulder press",
    "equipment": "dumbbell",
    "aliases": [
      "desenvolvimento sentado com halteres",
      "desenvolvimento com halteres sentado"
    ]
  },
  {
    "id": "0426",
    "name": "dumbbell standing overhead press",
    "equipment": "dumbbell",
    "aliases": [
      "desenvolvimento em pé com halteres",
      "desenvolvimento com halteres em pé"
    ]
  },
  {
    "id": "0091",
    "name": "barbell seated overhead press",
    "equipment": "barbell",
    "aliases": [
      "desenvolvimento sentado com barra"
    ]
  },
  {
    "id": "2137",
    "name": "dumbbell arnold press",
    "equipment": "dumbbell",
    "aliases": [
      "desenvolvimento arnold",
      "desenvolvimento arnold com halteres"
    ]
  },
  {
    "id": "0602",
    "name": "lever seated reverse fly",
    "equipment": "leverage machine",
    "aliases": [
      "crucifixo inverso na máquina",
      "voador inverso na máquina"
    ]
  },
  {
    "id": "0225",
    "name": "cable standing cross-over high reverse fly",
    "equipment": "cable",
    "aliases": [
      "crucifixo inverso alto em pé na polia"
    ]
  },
  {
    "id": "0031",
    "name": "barbell curl",
    "equipment": "barbell",
    "aliases": [
      "rosca direta com barra",
      "rosca direta barra"
    ]
  },
  {
    "id": "0447",
    "name": "ez barbell curl",
    "equipment": "ez barbell",
    "aliases": [
      "rosca direta com barra w",
      "rosca direta com barra ez"
    ]
  },
  {
    "id": "0294",
    "name": "dumbbell biceps curl",
    "equipment": "dumbbell",
    "aliases": [
      "rosca direta com halteres",
      "rosca bíceps com halteres",
      "rosca de bíceps com halteres",
      "rosca simultânea com halteres"
    ]
  },
  {
    "id": "0285",
    "name": "dumbbell alternate biceps curl",
    "equipment": "dumbbell",
    "aliases": [
      "rosca alternada com halteres"
    ]
  },
  {
    "id": "0313",
    "name": "dumbbell hammer curl",
    "equipment": "dumbbell",
    "aliases": [
      "rosca martelo com halteres",
      "rosca martelo halteres"
    ]
  },
  {
    "id": "0165",
    "name": "cable hammer curl (with rope)",
    "equipment": "cable",
    "aliases": [
      "rosca martelo na polia com corda",
      "rosca martelo com corda"
    ]
  },
  {
    "id": "0070",
    "name": "barbell preacher curl",
    "equipment": "barbell",
    "aliases": [
      "rosca scott com barra reta"
    ]
  },
  {
    "id": "0372",
    "name": "dumbbell preacher curl",
    "equipment": "dumbbell",
    "aliases": [
      "rosca scott com halteres"
    ]
  },
  {
    "id": "0297",
    "name": "dumbbell concentration curl",
    "equipment": "dumbbell",
    "aliases": [
      "rosca concentrada com halter",
      "rosca concentrada com halteres"
    ]
  },
  {
    "id": "0315",
    "name": "dumbbell incline biceps curl",
    "equipment": "dumbbell",
    "aliases": [
      "rosca inclinada com halteres"
    ]
  },
  {
    "id": "0868",
    "name": "cable curl",
    "equipment": "cable",
    "aliases": [
      "rosca direta na polia"
    ]
  },
  {
    "id": "0200",
    "name": "cable pushdown (with rope attachment)",
    "equipment": "cable",
    "aliases": [
      "tríceps na polia com corda",
      "tríceps corda",
      "tríceps corda na polia"
    ]
  },
  {
    "id": "0201",
    "name": "cable pushdown",
    "equipment": "cable",
    "aliases": [
      "tríceps na polia com barra reta",
      "tríceps barra reta na polia"
    ]
  },
  {
    "id": "0241",
    "name": "cable triceps pushdown (v-bar)",
    "equipment": "cable",
    "aliases": [
      "tríceps na polia com barra v"
    ]
  },
  {
    "id": "0060",
    "name": "barbell lying triceps extension skull crusher",
    "equipment": "barbell",
    "aliases": [
      "tríceps testa com barra",
      "tríceps testa barra"
    ]
  },
  {
    "id": "0351",
    "name": "dumbbell lying triceps extension",
    "equipment": "dumbbell",
    "aliases": [
      "tríceps testa com halteres"
    ]
  },
  {
    "id": "0333",
    "name": "dumbbell kickback",
    "equipment": "dumbbell",
    "aliases": [
      "tríceps coice com halteres",
      "tríceps coice com halter"
    ]
  },
  {
    "id": "0194",
    "name": "cable overhead triceps extension (rope attachment)",
    "equipment": "cable",
    "aliases": [
      "tríceps francês na polia com corda",
      "tríceps francês com corda"
    ]
  },
  {
    "id": "0814",
    "name": "triceps dip",
    "equipment": "body weight",
    "aliases": [
      "mergulho nas paralelas",
      "mergulho em barras paralelas",
      "tríceps nas paralelas",
      "tríceps paralelas",
      "mergulho tríceps nas paralelas"
    ]
  },
  {
    "id": "0812",
    "name": "triceps dip (bench leg)",
    "equipment": "body weight",
    "aliases": [
      "mergulho no banco com pés apoiados em outro banco"
    ]
  },
  {
    "id": "0043",
    "name": "barbell full squat",
    "equipment": "barbell",
    "aliases": [
      "agachamento completo com barra",
      "agachamento livre profundo com barra",
      "agachamento com barra",
      "agachamento livre com barra"
    ]
  },
  {
    "id": "1436",
    "name": "barbell high bar squat",
    "equipment": "barbell",
    "aliases": [
      "agachamento com barra alta",
      "agachamento livre com barra alta"
    ]
  },
  {
    "id": "1435",
    "name": "barbell low bar squat",
    "equipment": "barbell",
    "aliases": [
      "agachamento com barra baixa",
      "agachamento livre com barra baixa"
    ]
  },
  {
    "id": "0042",
    "name": "barbell front squat",
    "equipment": "barbell",
    "aliases": [
      "agachamento frontal com barra",
      "agachamento frontal"
    ]
  },
  {
    "id": "0029",
    "name": "barbell clean-grip front squat",
    "equipment": "barbell",
    "aliases": [
      "agachamento frontal pegada clean",
      "agachamento frontal com pegada clean"
    ]
  },
  {
    "id": "0739",
    "name": "sled 45в° leg press",
    "equipment": "sled machine",
    "aliases": [
      "leg press 45 graus",
      "leg press 45"
    ]
  },
  {
    "id": "0743",
    "name": "sled hack squat",
    "equipment": "sled machine",
    "aliases": [
      "agachamento hack",
      "agachamento na máquina hack"
    ]
  },
  {
    "id": "0770",
    "name": "smith squat",
    "equipment": "smith machine",
    "aliases": [
      "agachamento no smith",
      "agachamento na máquina smith"
    ]
  },
  {
    "id": "0586",
    "name": "lever lying leg curl",
    "equipment": "leverage machine",
    "aliases": [
      "mesa flexora",
      "flexora deitada",
      "flexão de pernas deitado",
      "leg curl deitado"
    ]
  },
  {
    "id": "0599",
    "name": "lever seated leg curl",
    "equipment": "leverage machine",
    "aliases": [
      "cadeira flexora",
      "flexora sentada",
      "flexão de pernas sentado"
    ]
  },
  {
    "id": "0585",
    "name": "lever leg extension",
    "equipment": "leverage machine",
    "aliases": [
      "cadeira extensora",
      "extensora",
      "extensão de pernas na máquina",
      "extensão de joelhos na máquina",
      "extensão de pernas",
      "extensão de pernas sentado"
    ]
  },
  {
    "id": "0432",
    "name": "dumbbell stiff leg deadlift",
    "equipment": "dumbbell",
    "aliases": [
      "stiff com halteres",
      "stiff halteres"
    ]
  },
  {
    "id": "0085",
    "name": "barbell romanian deadlift",
    "equipment": "barbell",
    "aliases": [
      "levantamento terra romeno com barra",
      "terra romeno com barra"
    ]
  },
  {
    "id": "1459",
    "name": "dumbbell romanian deadlift",
    "equipment": "dumbbell",
    "aliases": [
      "levantamento terra romeno com halteres",
      "terra romeno com halteres"
    ]
  },
  {
    "id": "0032",
    "name": "barbell deadlift",
    "equipment": "barbell",
    "aliases": [
      "levantamento terra com barra",
      "levantamento terra convencional com barra"
    ]
  },
  {
    "id": "0117",
    "name": "barbell sumo deadlift",
    "equipment": "barbell",
    "aliases": [
      "levantamento terra sumô com barra",
      "terra sumô com barra"
    ]
  },
  {
    "id": "1760",
    "name": "dumbbell goblet squat",
    "equipment": "dumbbell",
    "aliases": [
      "agachamento goblet com halter"
    ]
  },
  {
    "id": "0336",
    "name": "dumbbell lunge",
    "equipment": "dumbbell",
    "aliases": [
      "afundo com halteres"
    ]
  },
  {
    "id": "0410",
    "name": "dumbbell single leg split squat",
    "equipment": "dumbbell",
    "aliases": [
      "agachamento búlgaro com halteres"
    ]
  },
  {
    "id": "0431",
    "name": "dumbbell step-up",
    "equipment": "dumbbell",
    "aliases": [
      "step up com halteres",
      "subida no banco com halteres"
    ]
  },
  {
    "id": "0597",
    "name": "lever seated hip abduction",
    "equipment": "leverage machine",
    "aliases": [
      "cadeira abdutora",
      "abdutora sentada",
      "abdução de quadril na máquina"
    ]
  },
  {
    "id": "0598",
    "name": "lever seated hip adduction",
    "equipment": "leverage machine",
    "aliases": [
      "cadeira adutora",
      "adutora sentada"
    ]
  },
  {
    "id": "0605",
    "name": "lever standing calf raise",
    "equipment": "leverage machine",
    "aliases": [
      "panturrilha em pé na máquina",
      "elevação de panturrilha em pé na máquina"
    ]
  },
  {
    "id": "0594",
    "name": "lever seated calf raise",
    "equipment": "leverage machine",
    "aliases": [
      "panturrilha sentada na máquina",
      "elevação de panturrilha sentada na máquina"
    ]
  },
  {
    "id": "1391",
    "name": "sled calf press on leg press",
    "equipment": "sled machine",
    "aliases": [
      "panturrilha no leg press"
    ]
  },
  {
    "id": "0417",
    "name": "dumbbell standing calf raise",
    "equipment": "dumbbell",
    "aliases": [
      "panturrilha em pé com halteres"
    ]
  },
  {
    "id": "1373",
    "name": "bodyweight standing calf raise",
    "equipment": "body weight",
    "aliases": [
      "panturrilha em pé com peso corporal"
    ]
  },
  {
    "id": "0662",
    "name": "push-up",
    "equipment": "body weight",
    "aliases": [
      "flexão de braço",
      "flexão de braços",
      "flexão de braços tradicional"
    ]
  },
  {
    "id": "0259",
    "name": "close-grip push-up",
    "equipment": "body weight",
    "aliases": [
      "flexão fechada",
      "flexão de braços fechada"
    ]
  },
  {
    "id": "2398",
    "name": "close-grip push-up (on knees)",
    "equipment": "body weight",
    "aliases": [
      "flexão fechada com joelhos apoiados",
      "flexão fechada de joelhos",
      "flexão fechada com apoio dos joelhos"
    ]
  },
  {
    "id": "0274",
    "name": "crunch floor",
    "equipment": "body weight",
    "aliases": [
      "abdominal crunch no chão",
      "abdominal curto no chão"
    ]
  },
  {
    "id": "0276",
    "name": "dead bug",
    "equipment": "body weight",
    "aliases": [
      "dead bug",
      "besouro morto"
    ]
  },
  {
    "id": "0872",
    "name": "reverse crunch",
    "equipment": "body weight",
    "aliases": [
      "abdominal reverso",
      "abdominal invertido"
    ]
  },
  {
    "id": "0687",
    "name": "russian twist",
    "equipment": "body weight",
    "aliases": [
      "abdominal russo",
      "rotação russa"
    ]
  },
  {
    "id": "0472",
    "name": "hanging leg raise",
    "equipment": "body weight",
    "aliases": [
      "elevação de pernas na barra fixa"
    ]
  },
  {
    "id": "0175",
    "name": "cable kneeling crunch",
    "equipment": "cable",
    "aliases": [
      "abdominal na polia ajoelhado",
      "crunch na polia ajoelhado"
    ]
  },
  {
    "id": "0630",
    "name": "mountain climber",
    "equipment": "body weight",
    "aliases": [
      "escalador",
      "mountain climber"
    ]
  },
  {
    "id": "1160",
    "name": "burpee",
    "equipment": "body weight",
    "aliases": [
      "burpee"
    ]
  },
  {
    "id": "2133",
    "name": "farmers walk",
    "equipment": "dumbbell",
    "aliases": [
      "caminhada do fazendeiro"
    ]
  },
  {
    "id": "0375",
    "name": "dumbbell pullover",
    "equipment": "dumbbell",
    "aliases": [
      "pullover com halter",
      "pullover com halteres"
    ]
  },
  {
    "id": "0406",
    "name": "dumbbell shrug",
    "equipment": "dumbbell",
    "aliases": [
      "encolhimento com halteres"
    ]
  },
  {
    "id": "0095",
    "name": "barbell shrug",
    "equipment": "barbell",
    "aliases": [
      "encolhimento com barra"
    ]
  },
  {
    "id": "3666",
    "name": "walking on incline treadmill",
    "equipment": "leverage machine",
    "aliases": [
      "caminhada na esteira inclinada",
      "esteira caminhada inclinada"
    ]
  },
  {
    "id": "0198",
    "name": "cable pulldown",
    "equipment": "cable",
    "aliases": [
      "puxada na polia alta",
      "puxada frontal na polia alta",
      "puxada frontal com pegada aberta",
      "puxada na polia alta com pegada aberta",
      "puxada alta"
    ]
  },
  {
    "id": "0514",
    "name": "jump squat",
    "equipment": "body weight",
    "aliases": [
      "agachamento com salto",
      "agachamento salto",
      "agachamento com salto sem peso"
    ]
  },
  {
    "id": "1452",
    "name": "lever seated crunch",
    "equipment": "leverage machine",
    "aliases": [
      "abdominal na máquina",
      "abdominal máquina",
      "abdominal sentado na máquina"
    ]
  },
  {
    "id": "1350",
    "name": "lever seated row",
    "equipment": "leverage machine",
    "aliases": [
      "remada baixa na máquina",
      "remada sentada na máquina"
    ]
  },
  {
    "id": "0383",
    "name": "dumbbell reverse fly",
    "equipment": "dumbbell",
    "aliases": [
      "crucifixo inverso com halteres no banco inclinado"
    ]
  },
  {
    "id": "0430",
    "name": "dumbbell standing triceps extension",
    "equipment": "dumbbell",
    "aliases": [
      "tríceps francês em pé com halter",
      "tríceps francês em pé com halteres"
    ]
  },
  {
    "id": "2188",
    "name": "dumbbell seated triceps extension",
    "equipment": "dumbbell",
    "aliases": [
      "tríceps francês sentado com halter"
    ]
  },
  {
    "id": "1409",
    "name": "barbell glute bridge",
    "equipment": "barbell",
    "aliases": [
      "elevação de quadril no chão com barra",
      "ponte de glúteos com barra"
    ]
  },
  {
    "id": "0705",
    "name": "side bridge v. 2",
    "equipment": "body weight",
    "aliases": [
      "prancha lateral sobre antebraço",
      "prancha lateral"
    ]
  },
  {
    "id": "1627",
    "name": "ez barbell close grip preacher curl",
    "equipment": "ez barbell",
    "aliases": [
      "rosca scott barra w pegada fechada",
      "rosca scott barra ez pegada fechada"
    ]
  },
  {
    "id": "0233",
    "name": "cable standing rear delt row (with rope)",
    "equipment": "cable",
    "aliases": [
      "Face pull na polia com corda",
      "Face pull",
      "Face pull na polia"
    ]
  },
  {
    "id": "1457",
    "name": "barbell standing wide military press",
    "equipment": "barbell",
    "aliases": [
      "Desenvolvimento militar em pé com barra (pegada aberta)",
      "Desenvolvimento militar em pé com barra"
    ]
  },
  {
    "id": "3013",
    "name": "low glute bridge on floor",
    "equipment": "body weight",
    "aliases": [
      "Elevação de quadril no chão sem peso",
      "Ponte de glúteos sem peso"
    ]
  }
]

export type HostedZipExercise = { id: string; name: string; equipment: string; aliases: string[] }
export const hostedZipCatalog: readonly HostedZipExercise[] = catalog
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
const labels = new Map<string, HostedZipExercise | null>()
const ids = new Map(hostedZipCatalog.map(e => [e.id, e]))
for (const entry of hostedZipCatalog) {
  for (const label of [entry.name, ...entry.aliases]) {
    const k = normalize(label)
    if (labels.has(k) && labels.get(k)?.id !== entry.id) labels.set(k, null)
    else labels.set(k, entry)
  }
}

// Only resolve a generic label if the written exercise instructions explicitly disambiguate
// the equipment or position. Never select an animation just because the muscle group matches.
const generic: Record<string, { bar?: string; dumbbells?: string; cable?: string; seated?: string; standing?: string; incline?: string; machine?: string }> = {
  "supino reto": { bar: "0025", dumbbells: "0289" },
  "supino inclinado": { bar: "0047", dumbbells: "0314" },
  "supino declinado": { bar: "0033", dumbbells: "0301" },
  "remada curvada": { bar: "0027", dumbbells: "0293" },
  "remada unilateral": { dumbbells: "0292" },
  "elevacao lateral": { dumbbells: "0334", cable: "0178" },
  "elevacao frontal": { bar: "0041", dumbbells: "0310", cable: "0162" },
  "rosca direta": { bar: "0031", dumbbells: "0294", cable: "0868" },
  "rosca martelo": { dumbbells: "0313" },
  "triceps testa": { bar: "0060", dumbbells: "0351" },
  "levantamento terra romeno": { bar: "0085", dumbbells: "1459" },
  "stiff": { dumbbells: "0432" },
  "agachamento livre": { bar: "0043" },
  "agachamento": { bar: "0043" },
  "desenvolvimento com halteres": { seated: "0405", standing: "0426" },
  "desenvolvimento com barra": { seated: "0091" },
  "leg press": { incline: "0739" },
  "leg curl": {},
  "rosca scott": { bar: "0070", dumbbells: "0372" },
  "triceps na polia alta": {},
  "triceps na polia baixa": {},
  "triceps frances": {},
  "crucifixo inverso": { machine: "0602" },
  "encolhimento de ombros": { bar: "0095", dumbbells: "0406" },
  "agachamento bulgaro": { dumbbells: "0410" },
  "elevacao de panturrilha em pe": { machine: "0605", dumbbells: "0417" },
  "elevacao de panturrilha sentado": { machine: "0594" },
  "elevacao de panturrilha sentada": { machine: "0594" },
  "panturrilha em pe": { machine: "0605", dumbbells: "0417" },
  "panturrilha sentado": { machine: "0594" },
  "panturrilha sentada": { machine: "0594" },
  "elevacao de quadril": {},
  "desenvolvimento militar": { seated: "0091" },
}
export function findHostedZipExercise(name: string, description = ""): HostedZipExercise | undefined {
  const variant = resolveDemoVariant(name, description)
  if (variant === null) return undefined
  if (variant) return labels.get(normalize(variant.label)) ?? undefined
  const n = normalize(name)
  if (labels.has(n)) return labels.get(n) ?? undefined
  const g = generic[n]
  if (!g) return
  const d = normalize(description)
  if (/\b(ou|alternativamente)\b/.test(d) || /\bsem (a |os |as |o )?(barra|halteres|halter|polia|cabo)\b/.test(d)) return
  const bar = /\b(barra|barbell)\b/.test(d) && !/\b(barra w|barra ez|smith|barra guiada)\b/.test(d)
  const dumbbells = /\b(halter|halteres|dumbbell|dumbbells)\b/.test(d)
  const cable = /\b(polia|cabo|cable)\b/.test(d)
  const machine = /\b(maquina|smith)\b/.test(d)
  if (([bar, dumbbells, cable, machine].filter(Boolean)).length > 1) return
  if (n === "leg press") {
    return /\b(45 graus|45|inclinado)\b/.test(d) && !/\b(horizontal|vertical|unilateral)\b/.test(d) ? ids.get(g.incline!) : undefined
  }
  if (n === "leg curl") {
    const lying = /\b(deitado|deitada|deite se|mesa flexora)\b/.test(d)
    const seated = /\b(sentado|sentada|sente se|cadeira flexora)\b/.test(d)
    return lying === seated ? undefined : ids.get(lying ? "0586" : "0599")
  }
  if (n === "rosca scott" && /\b(barra w|barra ez)\b/.test(d)) return /\bpegada fechada\b/.test(d) ? ids.get("1627") : undefined
  if (n === "rosca martelo" && cable && /\bcorda\b/.test(d)) return ids.get("0165")
  if (n === "triceps na polia alta") {
    if (/\bcorda\b/.test(d) && !/\b(acima da cabeca|atras da cabeca)\b/.test(d)) return ids.get("0200")
    if (/\bbarra reta\b/.test(d)) return ids.get("0201")
    if (/\bbarra v\b/.test(d)) return ids.get("0241")
    return
  }
  if (n === "triceps na polia baixa") return /\bcorda\b/.test(d) && /\b(acima da cabeca|atras da cabeca)\b/.test(d) ? ids.get("0194") : undefined
  if (n === "triceps frances") {
    if (cable && /\bcorda\b/.test(d)) return ids.get("0194")
    if (dumbbells && /\bem pe\b/.test(d)) return ids.get("0430")
    if (dumbbells && /\b(sentado|sentada|sente se)\b/.test(d)) return ids.get("2188")
    return
  }
  if (n === "crucifixo inverso" && dumbbells && /\bbanco inclinado\b/.test(d)) return ids.get("0383")
  if (n === "elevacao de quadril") return bar && /\b(chao|solo)\b/.test(d) && !/\bbanco\b/.test(d) ? ids.get("1409") : undefined
  if (n.startsWith("desenvolvimento")) {
    const seated = /\b(sentado|sentada|sente se|sentar no banco)\b/.test(d)
    const standing = /\bem pe\b/.test(d)
    if (seated === standing || (n === "desenvolvimento militar" && !bar)) return
    const id = seated ? g.seated : g.standing
    return id ? ids.get(id) : undefined
  }
  const id = bar ? g.bar : dumbbells ? g.dumbbells : cable ? g.cable : machine ? g.machine : undefined
  return id ? ids.get(id) : undefined
}
export function hostedZipPaths(id: string) {
  return { video: `/api/zip-exercise-media?id=${id}&kind=video`, poster: `/api/zip-exercise-media?id=${id}&kind=poster` }
}
