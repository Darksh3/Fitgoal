"use client"

import HalLoader from "@/components/hal-loader"
import { WORKOUT_TIME_OPTIONS } from "@/lib/workout-time-change"

import { useState, useEffect, useLayoutEffect, useRef } from "react"
import type { KeyboardEvent, ReactNode, CSSProperties } from "react"

import { Input } from "@/components/ui/input"

import { Slider } from "@/components/ui/slider"

import { Textarea } from "@/components/ui/textarea"

import { ArrowLeft, ArrowRight, CheckCircle, Droplets, X, Dumbbell, Clock, ShieldCheck, Target, Leaf, Mail } from "lucide-react"
import "./premium-v13.css"
import { MeasuresStep, CalendarStep } from "./premium-controls"
import { goalDirection, goalPlanningScenario } from "@/lib/onboarding-journey"
import { FitGoalOrb, GoalJourney, ProfileCheckpoint, RoutineCheckpoint } from "@/components/onboarding-journey"
import { QUIZ_FLOW_VERSION, QUIZ_CANONICAL_TOTAL, getQuizSteps, getAdjacentQuizStep, getQuizPhase } from "./quiz-flow"

import { useRouter } from "next/navigation"

import { db, auth } from "@/lib/firebaseClient"

import { usePixel } from "@/components/pixel-tracker"

import { doc, setDoc, getDoc, runTransaction } from "firebase/firestore"

import { onAuthStateChanged, signInAnonymously } from "firebase/auth"

import { quizRegistrationFields, isoDate } from "@/lib/admin-metrics"
import { calculateScientificCalories } from "@/lib/calorieCalculator"
import { actualQuizScreen, PREMIUM_SCREEN_VERSION, safeQuizAttribution } from "@/lib/onboarding-analytics"
import { initialWorkoutWeek, quizTrainingWeekdays } from "@/lib/workout-week"

interface QuizData {
  gender: string
  bodyType: string
  goal: string[]
  subGoal: string
  bodyFat: number
  problemAreas: string[]
  diet: string
  sugarFrequency: string[]
  waterIntake: string
  allergies: string
  allergyDetails: string
  wantsSupplement: string
  supplementType: string
  recommendedSupplement: string
  weightChangeType: string
  height: string
  heightUnit: "cm" | "inches" // Added specific type for heightUnit
  currentWeight: string
  targetWeight: string
  weightUnit: "kg" | "lbs" // Added specific type for weightUnit
  timeToGoal: string
  name: string
  workoutTime: string
  experience: string
  equipment: string[]
  exercisePreferences: {
    cardio: string
    pullups: string
    yoga: string
  }
  trainingDaysPerWeek: number
  trainingWeekdays: number[] // Exact selected weekdays, Monday=0 through Sunday=6.
  email: string
  imc: number
  imcClassification: string
  imcStatus: string
  age: number
  strengthTraining?: string
  weight: string // This seems redundant with currentWeight. Consider unifying.
  healthConditions: string[]
  supplement: string // This seems redundant with wantsSupplement. Consider unifying.
  sweetsFrequency: string[]
  cardioFeeling: string
  strengthFeeling: string
  stretchingFeeling: string
  trainingDays: string // This seems redundant with trainingDaysPerWeek. Consider unifying.
  previousProblems: string[]
  additionalGoals: string[]
  foodPreferences: {
    vegetables: string[]
    grains: string[]
    ingredients: string[]
    meats: string[]
    fruits: string[]
  }
  alcoholFrequency?: string
  letMadMusclesChoose?: boolean // Added for food preference step
}
// </CHANGE>

const initialQuizData: QuizData = {
  gender: "",
  bodyType: "",
  goal: [],
  subGoal: "",
  bodyFat: 15,
  problemAreas: [],
  diet: "",
  sugarFrequency: [],
  waterIntake: "",
  allergies: "",
  allergyDetails: "",
  wantsSupplement: "",
  supplementType: "",
  recommendedSupplement: "",
  weightChangeType: "",
  height: "",
  heightUnit: "cm",
  currentWeight: "",
  targetWeight: "",
  weightUnit: "kg",
  timeToGoal: "",
  name: "",
  workoutTime: "",
  experience: "",
  equipment: [],
  exercisePreferences: {
    cardio: "",
    pullups: "",
    yoga: "",
  },
  trainingDaysPerWeek: 0,
  trainingWeekdays: [],
  email: "",
  imc: 0,
  imcClassification: "",
  imcStatus: "",
  age: 0,
  weight: "", // Redundant, consider removing or unifying with currentWeight
  healthConditions: [], // Redundant with allergyDetails, consider unifying.
  supplement: "", // Redundant, consider unifying with wantsSupplement.
  sweetsFrequency: [], // This is likely meant to be sugarFrequency.
  cardioFeeling: "",
  strengthFeeling: "",
  stretchingFeeling: "",
  trainingDays: "", // Will be set by user selection in case 23
  previousProblems: [],
  additionalGoals: [],
  foodPreferences: {
    vegetables: [],
    grains: [],
    ingredients: [],
    meats: [],
    fruits: [],
  },
  alcoholFrequency: "",
  letMadMusclesChoose: false, // Default value for the new toggle
}

const debugDataFlow = (stage: string, data: any) => {
  const timestamp = new Date().toISOString()
  const logEntry = {
    timestamp,
    stage,
    trainingFrequency: data?.trainingDays || "not found",
    exerciseCount: data?.exercises?.length || "not found",
    stackTrace: new Error().stack?.split("\n")[2],
  }

  console.log(`[DATA_FLOW] ${stage}:`, logEntry)

  // Store debug history in sessionStorage for analysis
  if (typeof window !== "undefined") {
    const debugHistory = JSON.parse(sessionStorage.getItem("debugHistory") || "[]")
    debugHistory.push(logEntry)
    sessionStorage.setItem("debugHistory", JSON.stringify(debugHistory))
  }
}

const debugFrequencySelection = (frequency: number) => {
  console.log(`[QUIZ] Frequency selected: ${frequency}`)
  console.log(`[QUIZ] Window available: ${typeof window !== "undefined"}`)
  console.log(
    `[QUIZ] Current localStorage:`,
    typeof window !== "undefined" ? localStorage.getItem("quizData") : "SSR mode",
  )

  // Check for hydration mismatches
  if (typeof window !== "undefined") {
    const stored = localStorage.getItem("quizData")
    if (stored) {
      try {
        const parsed = JSON.parse(stored)
        console.log(`[QUIZ] Stored frequency: ${parsed.trainingDaysPerWeek}`)
      } catch (error) {
        console.error("[QUIZ] localStorage parse error:", error)
      }
    }
  }
}

const normalizeHeight = (value: string): string => {
  // Remove all spaces
  let normalized = value.replace(/\s/g, "")

  // If contains comma or period, treat as meters and convert to cm
  if (normalized.includes(",") || normalized.includes(".")) {
    // Replace comma with period for parseFloat
    normalized = normalized.replace(",", ".")
    const meters = Number.parseFloat(normalized)

    // If valid number and reasonable range (0.5m to 2.5m)
    if (!Number.isNaN(meters) && meters > 0.5 && meters < 2.5) {
      return Math.round(meters * 100).toString()
    }
  }

  // Return as-is if already in cm format or invalid
  return normalized
}

type VisualOption={value:string;label:string;desc?:string;art?:string;icon?:ReactNode;extra?:string}
const ICONS:Record<string,string>={
 check:'M5 12l4 4L19 6',user:'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
 man:'M8 20v-6M16 20v-6M8 9a4 4 0 0 1 8 0v5H8zM14 3l5 0 0 5m0-5-4 4',woman:'M12 3a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Zm0 9v9m-4-5h8',
 target:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18m0 4a5 5 0 1 1 0 10 5 5 0 0 1 0-10m0 4h.01',
 dumbbell:'M4 8v8M7 6v12M17 6v12M20 8v8M7 12h10M2 10v4m20-4v4',
 flame:'M12 3c2 4 0 5 2 7 2-1 2-2 3-3 3 5 5 12-1 14-7 3-12-2-11-7 0-4 3-8 7-11Zm-1 10c-3 3-2 6 1 7 4-1 4-4 1-7',
 heart:'M12 20S3 15 3 9a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 6-9 11-9 11Z',
 pulse:'M2 12h5l3-7 4 14 3-7h5',bolt:'M13 2 3 14h8l-1 8 11-13h-9z',
 scale:'M3 6h18v14H3zM7 10a5 5 0 0 1 10 0M12 10l2-2',ruler:'M3 20 20 3l2 2L5 22zm5-9 3 3m1-7 3 3m1-7 2 2',
 leaf:'M20 4c-8 0-15 4-15 10a5 5 0 0 0 5 5c6 0 10-7 10-15ZM4 20 16 8',
 dish:'M4 8a8 8 0 1 0 16 0M2 8h20M7 19h10M12 2v3',
 water:'M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13Zm-4 13c0 2 1.5 3 3 3',
 glass:'M5 3h14l-2 19H7zM6 10h12',sweet:'M4 10 2 6l5 1 3-3 4 4 5-1 3 5-5 2-3 5-4-4-5 1z',
 cup:'M6 5h12v5a6 6 0 0 1-12 0zm3 14h6m-3-3v3m6-12h3v3a3 3 0 0 1-3 3',
 calendar:'M3 6h18v15H3zM7 3v6m10-6v6M3 11h18m4 3h2m4 0h2',
 clock:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-16v6l4 2',
 shoe:'M4 15c4 1 6-4 7-8l3 5 6 2c2 1 2 4 0 5H4a2 2 0 0 1 0-4Z',
 flex:'M3 19c0-5 3-4 5-6l3-6 3 1-1 5c2 0 3-2 5-2 4 0 4 6 2 8H3Z',
 shield:'M12 2 4 5v7c0 5 5 8 8 10 3-2 8-5 8-10V5zM8 12l3 3 5-6',
 sleep:'M19 13A8 8 0 0 1 11 4a9 9 0 1 0 9 12l-1-3zM17 3h4l-4 4h4',
 book:'M12 6C9 3 5 3 2 5v14c4-2 7-1 10 1 3-2 6-3 10-1V5c-3-2-7-2-10 1Zm0 0v14',
 gym:'M3 21V7l9-4 9 4v14M6 21v-8h12v8M9 13v8m6-8v8',
 home:'M3 11 12 3l9 8v10h-6v-6H9v6H3z',
 spark:'M12 2v5m0 10v5M2 12h5m10 0h5M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3',
 trend:'M3 19V4m0 15h18M6 14l5-4 4 2 6-7m-5 0h5v5',
 pause:'M8 4h2v16H8zM14 4h2v16h-2z',brain:'M8 4a4 4 0 0 1 4 4 4 4 0 0 1 8 0c2 3 1 7-2 8-1 3-4 3-6 1-2 2-5 2-6-1-3-1-4-5-2-8a4 4 0 0 1 4-4Zm4 4v9',
 pill:'M5 19a5 5 0 0 1 0-7l7-7a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7 0Zm4-10 6 6',
 chat:'M4 4h16v11H9l-5 5zm4 5h8m-8 3h5',
 lock:'M6 10V7a6 6 0 0 1 12 0v3M4 10h16v11H4zM12 14v3',
 info:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18m0 4h.01m0 4v6',
 edit:'m4 15 11-11 5 5L9 20H4zm8-8 5 5',
 weightRise:'M4 4h16v16H4zM8 10a4 4 0 0 1 8 0M12 10l2-2m-8 7 3-3 3 3m-3-3v5M18 13v5',
 weightCycle:'M4 4h16v16H4zM7 10h10m-8-2-2 2 2 2m6 2 2 2-2 2m-8-2h10',
 weightHard:'M4 4h16v16H4zM8 11a4 4 0 0 1 8 0M12 11l-2-2m-3 7h10m-5-3 3 3-3 3',
 allergyAlert:'M12 2 4 5v7c0 5 4 8 8 10 4-2 8-5 8-10V5zm0 5v6m0 3h.01M3 3l18 18',
 allergyClear:'M12 2 4 5v7c0 5 4 8 8 10 4-2 8-5 8-10V5zM7.5 12.5l3 3 6-6',
 supplementScoop:'M3 5h11l-1.5 9H5zM14 8h5c2 0 3 2 1 3l-7 3M5 14h7v3H5zM7 4h3m8 10v4m-2-2h4',
 supplementFood:'M3 8h18M4 8a8 8 0 0 0 16 0M7 20h10M12 2v3m6-2 2 2m-16 0 2-2',
 email:'M3 5h18v14H3zM3 6l9 7 9-7',
 minus:'M5 12h14',plus:'M5 12h14m-7-7v14'
};
const FEMALE_FOCUS_PATHS:Record<string,string[]>={
  Peito:['M62 194 Q84 181 110 188 Q130 190 151 180 Q172 184 183 202 L186 229 Q173 250 145 254 L112 253 Q79 255 63 239 Q56 216 62 194Z'],
  Braços:['M28 177 Q39 168 48 184 L46 248 Q42 279 32 308 L16 310 Q11 300 14 281 L17 222 Q17 193 28 177Z','M15 324 Q23 315 33 323 L30 374 L28 427 Q24 454 18 466 L8 466 Q4 445 8 416 L10 374Z','M185 175 Q204 172 216 195 L243 248 Q251 266 254 282 L239 292 L220 274 L187 231 Q178 203 185 175Z','M246 294 Q258 291 258 304 Q246 334 226 351 L211 359 L198 346 Q221 325 232 304Z'],
  Barriga:['M76 329 Q123 326 169 329 L174 350 Q172 366 160 373 L96 371 Q74 370 69 357Z'],
  Pernas:['M51 499 Q72 503 104 502 Q113 541 111 583 L101 647 Q91 662 72 656 L59 638 Q54 612 53 583Z','M131 497 Q161 495 190 485 Q202 491 196 514 L180 589 L168 635 Q157 652 139 647 Q125 639 124 613 L124 550Z','M73 666 Q91 675 104 660 L117 713 L113 755 Q110 770 103 781 L91 765 L82 729 L75 697Z','M139 666 Q156 670 169 648 L159 711 L143 772 L130 806 L114 803 Q119 775 121 741 L127 699Z']
};
const SYMBOLS=new Set(["weightRise", "weightCycle", "weightHard", "allergyAlert", "allergyClear", "supplementScoop", "supplementFood", "foodVegetables", "foodGrains", "foodIngredients", "foodMeats", "foodFruits", "dietVegetarian", "dietVegan", "dietKeto", "dietMediterranean", "dietAny", "sweetRare", "sweetOften", "sweetDaily", "sweetNone", "alcoholRare", "alcoholOften", "alcoholDaily", "alcoholNone", "user", "target", "calendar", "clock", "dumbbell", "heart", "pulse", "bolt", "water", "glass", "scale", "ruler", "flex", "shoe", "brain", "gym", "home", "sleep", "lock", "info", "chat", "shield", "trend", "flame", "email", "edit", "spark", "dish"])
function Glyph({name,kind="original"}:{name:string;kind?:"original"|"line"|"custom"}){
 if(kind==="custom")return <svg className="v11-colored-glyph" viewBox="0 0 48 48" aria-hidden="true"><use href={"/brand/quiz-custom-icons.svg#"+name} width="48" height="48"/></svg>
 if(kind==="line")return <svg className="fg-line" viewBox="0 0 24 24" aria-hidden="true"><use href={"/brand/quiz-line-icons.svg#"+name} width="24" height="24"/></svg>
 if(SYMBOLS.has(name))return <svg className="fg-glyph" viewBox="0 0 48 48" aria-hidden="true"><use href={"/brand/quiz-icons.svg#"+name} width="48" height="48"/></svg>
 return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]||ICONS.target}/></svg>
}
const pic=(name:string,kind:"original"|"line"|"custom"="original")=><Glyph name={name} kind={kind}/>
const emoji=(symbol:string)=><span className="color-emoji" aria-hidden="true">{symbol}</span>
const GOALS:Record<string,string>={"perder-peso":"Perder peso e queimar gordura","ganhar-massa":"Ganhar massa muscular e definir o corpo","melhorar-saude":"Melhorar saúde, disposição e bem-estar","aumentar-resistencia":"Aumentar minha resistência física"}
const DIETS:Record<string,string>={vegetariano:"Vegetariano",vegano:"Vegano",keto:"Keto",mediterraneo:"Mediterrâneo","nao-sigo":"Como de tudo"}
const TIMES:Record<string,string>=WORKOUT_TIME_OPTIONS
const EQUIP:Record<string,string>={gym:"Academia completa",dumbbells:"Halteres",bodyweight:"Apenas peso corporal"}
const FOOD_GROUPS=[
 {key:"vegetables",label:"Vegetais",icon:"foodVegetables",items:["Brócolis","Alface","Cebola","Pimentão","Repolho","Cenoura","Tomate"]},
 {key:"grains",label:"Grãos e cereais",icon:"foodGrains",items:["Arroz","Quinoa","Cuscuz","Fubá","Farinha"]},
 {key:"ingredients",label:"Ingredientes",icon:"foodIngredients",items:["Abacate","Feijões","Ovos","Aveia","Granola","Queijo","Leite","Leite vegetal"]},
 {key:"meats",label:"Carnes e peixes",icon:"foodMeats",items:["Carne moida","Carne bovina","Frango","Carne de porco","Peixe"]},
 {key:"fruits",label:"Frutas",icon:"foodFruits",items:["Maçã","Pera","Kiwi","Bananas","Caqui","Pêssego","Frutas vermelhas","Uva","Romã","Frutas tropicais (abacaxi, mamão, pitaya)"]}
] as const
const FOCUS_REGIONS=["Peito","Braços","Barriga","Pernas","Tudo"]
const MALE_FOCUS:Record<string,Array<[number,"left"|"right",number,number,number,number]>>={
 Peito:[[21,"left",34,21,11,-90],[21,"right",32,21,11,-89]],
 "Braços":[[23,"left",20,9,10,4],[36,"left",17,8,12,6],[23,"right",19,9,10,-12],[36,"right",15,8,12,-1]],
 Barriga:[[31,"left",40,12,4.5,0],[31,"right",40,10,4.5,0],[35,"left",40,11,4.5,0],[35,"right",40,11,4.5,0],[39,"left",41,11,4,0],[39,"right",41,10,4,0]],
 Pernas:[[50,"left",31,16,15,12],[72,"left",23,11,16,10],[50,"right",31,15,15,-12],[72,"right",25,11,16,-6]]
}
function FocusFigure({female,areas}:{female:boolean;areas:string[]}){
 const active=(n:string)=>areas.includes("Tudo")||areas.includes(n)
 return <div className={"focus-original "+(female?"female-focus-original":"")}><img className="focus-model" src={female?"/images/wbody.webp":"/images/body.webp"} alt="Modelo corporal FitGoal"/>
 {female?<svg className="female-focus-map" viewBox="0 0 270 922" aria-hidden="true">{Object.entries(FEMALE_FOCUS_PATHS).flatMap(([region,paths])=>paths.map((d,i)=><path key={region+i} data-region={region} className={"female-focus-zone "+(active(region)?"active":"")} d={d}/>))}</svg>:Object.entries(MALE_FOCUS).flatMap(([region,tuples])=>tuples.map(([top,side,offset,width,height,rotation],i)=><i key={region+i} aria-hidden="true" className={"focus-zone "+(active(region)?"active":"")} style={{top:top+"%",[side]:offset+"%",width:width+"%",height:height+"%",transform:"rotate("+rotation+"deg)"}}/>))}
 </div>
}
function VisualOptions({options,selected,onSelect,layout="",multi=false}:{options:VisualOption[];selected:string|string[];onSelect:(value:string)=>void;layout?:string;multi?:boolean}){
 return <div className={"option-list "+layout+(options.length>=5?" compact":"")}>{options.map(o=>{
 const chosen=Array.isArray(selected)?selected.includes(o.value):selected===o.value
 return <button key={o.value} type="button" data-value={o.value} aria-pressed={chosen} onClick={()=>onSelect(o.value)} className={["option",chosen?"selected":"",multi?"multi":"",o.art?"asset-option":"",o.extra||""].join(" ")}>{o.art?<span className="option-icon model-icon"><img className="option-art" src={o.art} alt="" draggable={false}/></span>:o.icon?<span className={"option-icon "+(o.extra?.includes("emoji-option")||o.extra?.includes("color-water-option")?"custom-option-icon":"")}>{o.icon}</span>:null}<span className="option-text"><b>{o.label}</b>{o.desc&&<small>{o.desc}</small>}</span><span className="check" aria-hidden="true"><Glyph name="check"/></span></button>
 })}</div>
}
function QuizHeading({title,desc,kicker,center=false}:{title:string;desc?:string;kicker:string;center?:boolean}){
 return <div className={"question-top "+(center?"gender-centered":"")}><div className="kicker">{kicker}</div><h1>{title}</h1>{desc&&<p>{desc}</p>}</div>
}

export default function QuizPage() {
  const { trackLead, trackQuizStart, trackViewContent, trackQuizStep } = usePixel()
  const [currentStep, setCurrentStep] = useState(1)
  const [chapterOverlay,setChapterOverlay]=useState<number|null>(0)
  const chapterLast=useRef<number|null>(null)
  const [measurePart,setMeasurePart]=useState<"age"|"height"|"weights">("age")
  const [foodCategory,setFoodCategory]=useState(0)
  const [bodyFatUnknown,setBodyFatUnknown]=useState(false)
  const [showPaper,setShowPaper]=useState(true)
  const [checkpoint, setCheckpoint] = useState<11 | 23 | null>(null)
  const [quizData, setQuizData] = useState<QuizData>(initialQuizData)
  const router = useRouter()
  const [currentUser, setCurrentUser] = useState<any>(null)
  const lockedAccountEmail = currentUser && !currentUser.isAnonymous && currentUser.emailVerified && currentUser.email ? String(currentUser.email) : ""
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState("")
  const [debugMode, setDebugMode] = useState(false)
  const sessionIdRef = useRef<string | null>(null)
  const lastActualScreenRef = useRef<string|null>(null)
  const screenSequenceRef = useRef(0)
  const lastViewedRef = useRef<number | null>(null)
  const hasInteractedRef = useRef(false)
  const entryTrackedRef = useRef(false)
  const submitLock = useRef(false)
  const questionRef = useRef<HTMLElement>(null)
  const visibleSteps = getQuizSteps(quizData.allergies)
  const progressIndex = Math.max(1, visibleSteps.indexOf(currentStep) + 1)
  const calendarDays=quizTrainingWeekdays(quizData) ?? []
  const updateTrainingWeekdays=(days:number[])=>{
    // All three fields are updated together, even when deselecting the last day.
    setQuizData(prev=>({...prev,trainingWeekdays:days,trainingDays:String(days.length),trainingDaysPerWeek:days.length}))
  }

  useEffect(() => {
    if (!sessionIdRef.current) {
      sessionIdRef.current = `quiz_premium_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`
    }
    if (!entryTrackedRef.current) {
      entryTrackedRef.current = true
      trackViewContent({ content_name: "Quiz FitGoal", content_category: "quiz" })
    }
  }, [trackViewContent])

  useEffect(() => {
    if (lastViewedRef.current !== currentStep) {
      lastViewedRef.current = currentStep
      trackQuizStep(currentStep, QUIZ_CANONICAL_TOTAL)
      if (sessionIdRef.current) {
        void fetch("/api/track-quiz-step", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          keepalive: true,
          body: JSON.stringify({
            sessionId: sessionIdRef.current,
            step: currentStep,
            totalSteps: QUIZ_CANONICAL_TOTAL,
            flowVersion: QUIZ_FLOW_VERSION,
            event: "view",
          }),
        }).catch(() => {})
      }
    }
    window.scrollTo({ top: 0, behavior: "auto" })
    questionRef.current?.focus({ preventScroll: true })
  }, [currentStep])

  useEffect(() => {
    if (checkpoint !== null) {
      window.scrollTo({ top: 0, behavior: "auto" })
      questionRef.current?.focus({ preventScroll: true })
    }
  }, [checkpoint])

  const [debugValues, setDebugValues] = useState({
    chest_left: { top: 23, left: 33, width: 14, height: 6, rotate: -90 },
    chest_right: { top: 23, right: 38, width: 14, height: 6, rotate: -90 },
    arm_upper_left: { top: 22, left: 23, width: 6, height: 12, rotate: 4 },
    arm_lower_left: { top: 37, left: 21, width: 5, height: 11, rotate: 2 },
    arm_upper_right: { top: 20, right: 27, width: 5, height: 11, rotate: -25 },
    arm_lower_right: { top: 32, right: 24, width: 5, height: 8, rotate: 29 },
    belly: { top: 31, left: 49, width: 22, height: 13, rotate: 0 },
    leg_upper_left: { top: 54, left: 34, width: 11, height: 14, rotate: -2 },
    leg_lower_left: { top: 73, left: 42, width: 5, height: 9, rotate: -17 },
    leg_upper_right: { top: 54, right: 40, width: 10, height: 14, rotate: 6 },
    leg_lower_right: { top: 72, right: 44, width: 6, height: 14, rotate: 9 },
    // Masculine markings
    m_chest_left: { top: 21, left: 34, width: 21, height: 11, rotate: -90 },
    m_chest_right: { top: 21, right: 32, width: 21, height: 11, rotate: -89 },
    m_arm_upper_left: { top: 23, left: 20, width: 9, height: 10, rotate: 4 },
    m_arm_lower_left: { top: 36, left: 17, width: 8, height: 12, rotate: 6 },
    m_arm_upper_right: { top: 23, right: 19, width: 9, height: 10, rotate: -12 },
    m_arm_lower_right: { top: 36, right: 15, width: 8, height: 12, rotate: -1 },
    m_abs_1_left: { top: 31, left: 40, width: 12, height: 4.5, rotate: 0 },
    m_abs_1_right: { top: 31, right: 40, width: 10, height: 4.5, rotate: 0 },
    m_abs_2_left: { top: 35, left: 40, width: 11, height: 4.5, rotate: 0 },
    m_abs_2_right: { top: 35, right: 40, width: 11, height: 4.5, rotate: 0 },
    m_abs_3_left: { top: 39, left: 41, width: 11, height: 4, rotate: 0 },
    m_abs_3_right: { top: 39, right: 41, width: 10, height: 4, rotate: 0 },
    m_leg_upper_left: { top: 50, left: 31, width: 16, height: 15, rotate: 12 },
    m_leg_lower_left: { top: 72, left: 23, width: 11, height: 16, rotate: 10 },
    m_leg_upper_right: { top: 50, right: 31, width: 16, height: 15, rotate: -12 },
    m_leg_lower_right: { top: 72, right: 25, width: 11, height: 16, rotate: -6 },
  })

  const updateDebugValue = (key: string, property: string, value: number) => {
    setDebugValues((prev) => ({
      ...prev,
      [key]: { ...prev[key], [property]: value },
    }))
  }

  const copyDebugValues = () => {
    navigator.clipboard.writeText(JSON.stringify(debugValues, null, 2))
    alert("Valores copiados para área de transferência!")
  }

  useEffect(() => {
    let active = true
    let authRevision = 0

    const restoreQuiz = async (user: any, revision: number) => {
      if (!active || revision !== authRevision || auth.currentUser?.uid !== user.uid) return
      setCurrentUser(user)
      try {
        localStorage.setItem("clientUid", user.uid)
      } catch {}
      if (!db) return
      try {
        const userDocSnap = await getDoc(doc(db, "users", user.uid))
        if (!active || revision !== authRevision || auth.currentUser?.uid !== user.uid || hasInteractedRef.current) return
        const saved = userDocSnap.data()?.quizData
        if (saved && typeof saved === "object") {
          const savedWeekdays=quizTrainingWeekdays(saved)
          // Visual only: restoration skips the entry chapter.
          setChapterOverlay(previous=>previous===0?null:previous)
          setQuizData({
            ...initialQuizData,
            ...saved,
            trainingWeekdays: savedWeekdays ?? [],
            ...(savedWeekdays ? {trainingDays:String(savedWeekdays.length),trainingDaysPerWeek:savedWeekdays.length}:{}),
            cardioFeeling: saved.cardioFeeling || saved.exercisePreferences?.cardio || "",
            strengthFeeling: saved.strengthFeeling || saved.exercisePreferences?.pullups || "",
            stretchingFeeling: saved.stretchingFeeling || saved.exercisePreferences?.yoga || "",
            exercisePreferences: { ...initialQuizData.exercisePreferences, ...(saved.exercisePreferences || {}) },
            foodPreferences: { ...initialQuizData.foodPreferences, ...(saved.foodPreferences || {}) },
          })
        }
      } catch (error) {
        console.error("Erro ao carregar respostas existentes:", error)
      }
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const revision = ++authRevision
      if (user) {
        await restoreQuiz(user, revision)
        return
      }
      setCurrentUser(null)
      try {
        // The subsequent auth event restores its own UID; the revision guard
        // also allows this path if that event has not occurred yet.
        const anonymousUser = await signInAnonymously(auth)
        await restoreQuiz(anonymousUser.user, revision)
      } catch (error) {
        console.error("Error signing in anonymously:", error)
      }
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    const prefetchImages = () => {
      const imagesToPrefetch: string[] = []

      // Prefetch images for next step based on current step
      if (currentStep === 1) {
        // Next: Body type images
        imagesToPrefetch.push(
          "/images/male-ectomorph-real-new.webp",
          "/images/male-mesomorph-real-new.webp",
          "/images/male-endomorph-real-new.webp",
          "/images/female-ectomorph-real-new.webp",
          "/images/female-mesomorph-real-new.webp",
          "/images/female-endomorph-real-new.webp",
        )
      } else if (currentStep === 2) {
        // Based on gender, prefetch body type images
        if (quizData.gender === "mulher") {
          imagesToPrefetch.push(
            "/images/female-ectomorph-real-new.webp",
            "/images/female-mesomorph-real-new.webp",
            "/images/female-endomorph-real-new.webp",
          )
        } else {
          imagesToPrefetch.push(
            "/images/male-ectomorph-real-new.webp",
            "/images/male-mesomorph-real-new.webp",
            "/images/male-endomorph-real-new.webp",
          )
        }
      } else if (currentStep === 3) {
        // Next: Goals images
        imagesToPrefetch.push(
          "/images/calories-icon.webp",
          "/images/body-icon.webp",
          "/images/slim-body-icon.webp",
          "/images/better-health-icon.webp",
          "/images/training-icon.webp",
        )
      } else if (currentStep === 4) {
        // Next: Sub-goal images based on gender
        if (quizData.gender === "mulher") {
          imagesToPrefetch.push(
            "/images/female-ectomorph-real-new.webp",
            "/images/female-mesomorph-real-new.webp",
            "/images/female-endomorph-real-new.webp",
          )
        } else {
          imagesToPrefetch.push(
            "/images/male-ectomorph-real-new.webp",
            "/images/male-mesomorph-real-new.webp",
            "/images/male-endomorph-real-new.webp",
          )
        }
      } else if (currentStep === 16) {
        // Next: Exercise preferences images
        if (quizData.gender === "mulher") {
          imagesToPrefetch.push(
            "/images/female-cardio-real.webp",
            "/images/female-pullup-real.webp",
            "/images/female-stretching-real.webp",
          )
        } else {
          imagesToPrefetch.push(
            "/images/male-cardio-real.webp",
            "/images/male-pullup-real.webp",
            "/images/male-stretching-real.webp",
          )
        }
      }

      // Prefetch all images
      imagesToPrefetch.forEach((src) => {
        const img = new Image()
        img.src = src
      })
    }

    prefetchImages()
  }, [currentStep, quizData.gender, quizData.bodyType]) // Added quizData.bodyType to dependency array

  const calculateIMC = (weight: number, height: number): { imc: number; classification: string; status: string } => {
    const heightInMeters = height / 100
    const imc = weight / (heightInMeters * heightInMeters)

    let classification = ""
    let status = ""

    if (imc < 18.5) {
      classification = "Abaixo do peso"
      status = "underweight"
    } else if (imc < 25) {
      classification = "Peso normal"
      status = "normal"
    } else if (imc < 30) {
      classification = "Sobrepeso"
      status = "overweight"
    } else {
      classification = "Obesidade"
      status = "obese"
    }

    return { imc: Math.round(imc * 10) / 10, classification, status }
  }

  const updateQuizData = (key: keyof QuizData, value: any) => {
    setQuizData((prev) => {
      const normalizedValue = key === "height" ? normalizeHeight(value) : value
      const updated = { ...prev, [key]: normalizedValue }

      // Recalcular IMC se necessário
      if (key === "currentWeight" || key === "height" || key === "weight") {
        const weight = Number.parseFloat(
          key === "currentWeight" ? normalizedValue : prev.currentWeight || (key === "weight" ? normalizedValue : "0"),
        )

        const height = Number.parseFloat(key === "height" ? normalizedValue : prev.height || "0")

        if (weight > 0 && height > 0) {
          const imcData = calculateIMC(weight, height)
          updated.imc = imcData.imc
          updated.imcClassification = imcData.classification
          updated.imcStatus = imcData.status
        }
      }

      return updated
    })
  }

  const updateExercisePreference = (exercise: string, preference: string) => {
    setQuizData((prev) => ({
      ...prev,
      exercisePreferences: {
        ...prev.exercisePreferences,
        [exercise]: preference,
      },
    }))
  }

  const handleArrayUpdate = (field: keyof QuizData, value: string, checked: boolean) => {
    setQuizData((prev) => {
      const currentArray = prev[field] as string[]
      if (checked) {
        return { ...prev, [field]: [...currentArray, value] }
      } else {
        return { ...prev, [field]: currentArray.filter((item) => item !== value) }
      }
    })
  }

  const calculateTimeToGoal = () => {
    const current = Number.parseFloat(quizData.weight)
    const target = Number.parseFloat(quizData.targetWeight)
    if (isNaN(current) || isNaN(target) || current <= 0 || target <= 0) return ""

    const weightDifference = Math.abs(current - target)
    const weeksNeeded = Math.ceil(weightDifference / 0.75)
    const targetDate = new Date()
    targetDate.setDate(targetDate.getDate() + weeksNeeded * 7)

    const months = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
    const day = targetDate.getDate()
    const month = months[targetDate.getMonth()]
    const year = targetDate.getFullYear()

    return `${day} de ${month}. de ${year}`
  }

  const getCurrentDate = () => {
    const currentDate = new Date()
    const months = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
    const day = currentDate.getDate()
    const month = months[currentDate.getMonth()]
    const year = currentDate.getFullYear()
    return `${day} de ${month}. de ${year}`
  }

  const generateAndSavePlan = async (data: QuizData, userId: string) => {
    console.log("generateAndSavePlan: Iniciando para userId:", userId)

    if (!db) {
      console.error("generateAndSavePlan: Firestore DB não inicializado.")
      return false
    }

    const session = auth.currentUser
    if (!session || session.uid !== userId) return false

    try {
      // Salva quizData no Firestore (coleção users)
      const userDocRef = doc(db, "users", userId)
      await setDoc(
        userDocRef,
        {
          quizData: data,
          lastActivity: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      )
      console.log("generateAndSavePlan: Quiz data saved to Firestore (users collection) successfully:", userId)

      // Salva dados do lead no Firestore (coleção leads)
      const leadDocRef = doc(db, "leads", userId)
      await setDoc(
        leadDocRef,
        {
          quizData: data,
          email: data.email,
          name: data.name,
          leadSource: "quiz_completion",
          completedAt: new Date().toISOString(),
          status: "quiz_completed",
          imc: data.imc, // Agora vem do quizData
          imcClassification: data.imcClassification, // Agora vem do quizData
          primaryGoals: data.goal,
          bodyType: data.bodyType,
          experience: data.strengthTraining, // Mapear strengthTraining para experience
          gender: data.gender,
          age: data.age,
          dietPreferences: data.diet,
          hasAllergies: data.allergies === "sim",
          waterIntake: data.waterIntake,
          workoutTime: data.workoutTime,
          equipment: data.equipment,
          trainingDaysPerWeek: Number.parseInt(data.trainingDays || "3"), // Ensure it's a number
          lastActivity: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
        { merge: true },
      )
      console.log("generateAndSavePlan: Lead data saved to Firestore (leads collection) successfully:", userId)

      console.log("generateAndSavePlan: Chamando API /api/generate-plans-on-demand...")
      const controller = new AbortController()
      // Aumentar o tempo limite para 120 segundos (2 minutos)
      const timeoutId = setTimeout(() => {
        controller.abort()
        console.warn(
          "generateAndSavePlan: Requisição para /api/generate-plans-on-demand excedeu o tempo limite (120s).",
        )
      }, 120000) // 120 segundos

      const response = await (async () => {
        try {
          if (auth.currentUser?.uid !== session.uid) throw new Error("Sessão alterada")
          return await fetch("/api/generate-plans-on-demand", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${await session.getIdToken()}` },
            body: JSON.stringify({ userId: session.uid, scope: "both" }),
            signal: controller.signal,
          })
        } finally {
          clearTimeout(timeoutId)
        }
      })()

      if (response.ok) {
        const result = await response.json()
        console.log("generateAndSavePlan: API /api-generate-plans-on-demand response:", result)
        // A API agora é responsável por salvar dietPlan e workoutPlan no Firestore
        // Não é necessário salvá-los aqui novamente.
      } else {
        const errorData = await response.json()
        console.error("generateAndSavePlan: Erro da API /api/generate-plans-on-demand:", {
          status: response.status,
          statusText: response.statusText,
          error: errorData,
        })
        console.warn("generateAndSavePlan: A geração falhou. Mantendo os planos existentes.")
        return false
      }
      return true
    } catch (error) {
      console.error("generateAndSavePlan: Erro geral na função:", error)
      return false
    } finally {
      console.log("generateAndSavePlan: Finalizado.")
    }
  }

  const getBodyImage = (gender: string) => {
    if (gender === "mulher") {
      return "/images/female-ectomorph-real-new.webp"
    }
    return "/images/male-ectomorph-real-new.webp"
  }

  const getBodyTypeImageForFocus = () => {
    const isWoman = quizData.gender === "mulher"
    const bodyType = quizData.bodyType
    if (!bodyType) return getBodyImage(quizData.gender)

    switch (bodyType) {
      case "ectomorfo":
        return isWoman ? "/images/female-ectomorph-real-new.webp" : "/images/male-ectomorph-real-new.webp"
      case "mesomorfo":
        return isWoman ? "/images/female-mesomorph-real-new.webp" : "/images/male-mesomorph-real-new.webp"
      case "endomorfo":
        return isWoman ? "/images/female-endomorph-real-new.webp" : "/images/male-endomorph-real-new.webp"
      default:
        return getBodyImage(quizData.gender)
    }
  }

  const markInteraction = () => {
    if (!hasInteractedRef.current) {
      hasInteractedRef.current = true
      trackQuizStart()
    }
  }

  const nextStep = () => {
    markInteraction()
    if (currentStep === 11 || currentStep === 23) {
      setCheckpoint(currentStep)
      return
    }
    setCurrentStep(getAdjacentQuizStep(currentStep, quizData.allergies, 1))
  }

  const continueCheckpoint = () => {
    if (checkpoint === null || checkpoint !== currentStep) return
    setCheckpoint(null)
    setCurrentStep(getAdjacentQuizStep(currentStep, quizData.allergies, 1))
  }

  const prevStep = () => {
    if (isSubmitting) return
    if (checkpoint !== null) {
      setCheckpoint(null)
      return
    }
    setCurrentStep(getAdjacentQuizStep(currentStep, quizData.allergies, -1))
  }

  const activateOption = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      event.currentTarget.click()
    }
  }

  const handleSubmit = async () => {
    if (submitLock.current) return
    if (!currentUser?.uid || auth.currentUser?.uid !== currentUser.uid) {
      setSubmitError("Não foi possível conectar sua sessão. Aguarde um instante e tente novamente.")
      return
    }
    const selectedWeekdays = quizTrainingWeekdays(quizData)
    if (!selectedWeekdays) {
      setCheckpoint(null)
      setCurrentStep(23)
      setSubmitError("Escolha os dias da semana em que pode treinar.")
      return
    }
    submitLock.current = true
    setIsSubmitting(true)
    setSubmitError("")

    try {
      // Use quizData.weight for IMC calculation as it's the most current weight input.
      const weightForIMC = Number.parseFloat(quizData.weight || "0")
      const heightForIMC = Number.parseFloat(quizData.height || "0")

      const { imc, classification, status } = calculateIMC(weightForIMC, heightForIMC)

      // Prepare updated quiz data before saving
      const normalizedQuizData = {
        ...quizData,
        email: lockedAccountEmail || quizData.email.trim(),
        name: quizData.name.trim(),
        uid: currentUser.uid, // Adicionar UID explicitamente
        currentWeight: quizData.weight, // Add currentWeight for results page
        imc: imc,
        imcClassification: classification,
        imcStatus: status,
        // </CHANGE> Renaming fields for consistency with the canProceed updates
        sweetsFrequency: quizData.sugarFrequency, // Use sweetsFrequency
        trainingDays: String(selectedWeekdays.length),
        trainingDaysPerWeek: selectedWeekdays.length,
        trainingWeekdays: selectedWeekdays,
        exercisePreferences: {
          cardio: quizData.cardioFeeling || quizData.exercisePreferences.cardio,
          pullups: quizData.strengthFeeling || quizData.exercisePreferences.pullups,
          yoga: quizData.stretchingFeeling || quizData.exercisePreferences.yoga,
        },
        cardioFeeling: quizData.cardioFeeling || quizData.exercisePreferences.cardio,
        strengthFeeling: quizData.strengthFeeling || quizData.exercisePreferences.pullups,
        stretchingFeeling: quizData.stretchingFeeling || quizData.exercisePreferences.yoga,
        healthConditions: quizData.allergies === "sim" && quizData.allergyDetails.trim() ? [quizData.allergyDetails] : [], // Convert allergyDetails to healthConditions array
        supplement: quizData.wantsSupplement, // Use supplement field
        previousProblems: quizData.previousProblems, // Include previousProblems
        letMadMusclesChoose: quizData.letMadMusclesChoose, // Include letMadMusclesChoose
      }
      const updatedQuizData = {
        ...normalizedQuizData,
        calorieGoal: calculateScientificCalories(normalizedQuizData),
      }
      setQuizData(updatedQuizData)

      const userDocRef = doc(db, "users", currentUser.uid)
      const leadDocRef = doc(db, "leads", currentUser.uid)

      // Read both documents before committing. Re-answering the quiz updates
      // the same UID without resetting trial/payment or the original date.
      await runTransaction(db, async tx => {
        const [existingUserDoc, existingLeadDoc] = await Promise.all([tx.get(userDocRef),tx.get(leadDocRef)])
        if(auth.currentUser?.uid!==currentUser.uid) throw new Error("Sessão alterada")
        const existingUser=existingUserDoc.data()??{}, existingLead=existingLeadDoc.data()??{}
        const now=new Date().toISOString()
        const finalQuizData={...updatedQuizData,initialWeight:existingUser.quizData?.initialWeight||updatedQuizData.weight}
        const leadFields=quizRegistrationFields(existingLead,now)
        let attribution:Record<string,string>={}
        try {attribution=safeQuizAttribution({utm_source:sessionStorage.getItem("utm_source"),utm_medium:sessionStorage.getItem("utm_medium"),utm_campaign:sessionStorage.getItem("utm_campaign")})}catch {}
        // Keep any existing first-touch campaign; do not store click IDs or URLs.
        const newAttribution=Object.fromEntries(Object.entries(attribution).filter(([key])=>!existingLead[key]))
        // Returning users may already have a ficha and not need regeneration.
        // Initialize only for an exact match, and never replace a saved week.
        const currentWorkout=[existingUser.workoutPlan,existingUser.plans?.workoutPlan].find(plan=>Array.isArray(plan?.days)&&plan.days.length)
        const firstWeek=currentWorkout ? initialWorkoutWeek(existingUser.workoutWeekV1,finalQuizData,currentWorkout.days) : null
        tx.set(userDocRef,{
          quizData:finalQuizData,email:updatedQuizData.email,name:updatedQuizData.name,updatedAt:now,
          ...(firstWeek ? {workoutWeekV1:firstWeek}:{}),
          ...(!isoDate(existingUser.createdAt)?{createdAt:isoDate(existingLead.createdAt)??leadFields.createdAt??now}:{}),
        },{merge:true})
        tx.set(leadDocRef,{
          quizData:finalQuizData,email:updatedQuizData.email,name:updatedQuizData.name,
          primaryGoals:updatedQuizData.goal,leadSource:"quiz_completion",...leadFields,...newAttribution,
        },{merge:true})
      })

      try {
        localStorage.setItem("quizData", JSON.stringify(updatedQuizData))
        debugDataFlow("QUIZ_LOCALSTORAGE_SAVE", updatedQuizData)
      } catch (error) {
        console.error("[QUIZ] Storage failed:", error)
      }

      // Completion is recorded only after both documents are persisted.
      try {
        trackLead({ content_name: "Quiz FitGoal Completo", content_category: "quiz" })
      } catch (error) {
        console.warn("Não foi possível registrar o evento de lead:", error)
      }
      if (sessionIdRef.current) {
        try {
          const token = await currentUser.getIdToken()
          const completionBody=JSON.stringify({sessionId:sessionIdRef.current,step:30,totalSteps:QUIZ_CANONICAL_TOTAL,flowVersion:QUIZ_FLOW_VERSION,event: "complete"})
          const sendCompletion=()=>fetch("/api/track-quiz-step",{method:"POST",headers:{"Content-Type":"application/json",Authorization: `Bearer ${token}`},keepalive:true,body:completionBody})
          // Best effort without blocking the customer's next screen. A retry
          // uses the same session and cannot duplicate a confirmed completion.
          void sendCompletion().then(r=>{if(r.status>=500||r.status===409)void sendCompletion().catch(()=>{})}).catch(()=>{void sendCompletion().catch(()=>{})})
        } catch (error) {
          console.warn("Não foi possível registrar a conclusão do quiz:", error)
        }
      }
      router.push("/quiz/results")
    } catch (error) {
      console.error("handleSubmit: Erro no handleSubmit:", error)
      setSubmitError("Não conseguimos salvar suas respostas. Seus dados continuam nesta tela; tente novamente.")
      submitLock.current = false
      setIsSubmitting(false)
    }
  }

  const BodyIllustration = ({
    type = "normal",
    highlightAreas = [],
    className = "w-32 h-48",
    gender = "male",
  }: {
    type?: string
    highlightAreas?: string[]
    className?: string
    gender?: string
  }) => {
    const getBodyImage = () => {
      if (currentStep === 1) {
        return gender === "female" ? "/images/female-ectomorph-real-new.webp" : "/images/male-ectomorph-real-new.webp"
      }
      if (type === "ectomorfo") {
        return gender === "female" ? "/images/female-ectomorph-real-new.webp" : "/images/male-ectomorph-real-new.webp"
      }
      if (type === "mesomorfo") {
        return gender === "female" ? "/images/female-mesomorph-real-new.webp" : "/images/male-mesomorph-real-new.webp"
      }
      if (type === "endomorfo") {
        return gender === "female" ? "/images/female-endomorph-real-new.webp" : "/images/male-endomorph-real-new.webp"
      }
      return gender === "female" ? "/images/female-ectomorph-real-new.webp" : "/images/male-ectomorph-real-new.webp"
    }
    return (
      <div className={`${className} relative`}>
        <img
          src={getBodyImage() || "/placeholder.svg"}
          alt={`${gender} ${type} body type`}
          className="w-full h-full object-contain"
          onError={(e) => {
            e.currentTarget.style.display = "none"
            e.currentTarget.nextElementSibling.style.display = "block"
          }}
        />
        <svg viewBox="0 0 100 150" className="w-full h-full" style={{ display: "none" }}>
          <path
            d="M50 10 C45 10 40 15 40 25 L40 35 C35 40 35 50 40 55 L40 90 C40 95 35 100 30 105 L30 140 C30 145 35 150 40 150 L60 150 C65 150 70 145 70 140 L70 105 C65 100 60 95 60 90 L60 55 C65 50 65 40 60 35 L60 25 C60 15 55 10 50 10 Z"
            fill="#D4A574"
            stroke="#B8956A"
            strokeWidth="1"
          />
          <circle cx="50" cy="20" r="12" fill="#D4A574" stroke="#B8956A" strokeWidth="1" />
          <ellipse cx="25" cy="45" rx="8" ry="20" fill="#D4A574" stroke="#B8956A" strokeWidth="1" />
          <ellipse cx="75" cy="45" rx="8" ry="20" fill="#D4A574" stroke="#B8956A" strokeWidth="1" />
          <rect x="35" y="85" width="30" height="20" rx="3" fill="#4A90A4" />
        </svg>
        {highlightAreas.length > 0 && (
          <div className="absolute inset-0 pointer-events-none">
            {highlightAreas.map((area) => (
              <div
                key={area}
                className="absolute bg-lime-500 bg-opacity-30 rounded-full animate-pulse"
                style={{
                  ...(area === "Peito" && { top: "25%", left: "35%", width: "30%", height: "15%" }),
                  ...(area === "Braços" && { top: "20%", left: "10%", width: "20%", height: "40%" }),
                  ...(area === "Barriga" && { top: "45%", left: "30%", width: "40%", height: "20%" }),
                  ...(area === "Pernas" && { top: "65%", left: "25%", width: "50%", height: "35%" }),
                }}
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  const ExerciseIllustration = ({ type, className = "w-full h-48" }: { type: string; className?: string }) => {
    const getExerciseImage = () => {
      const isWoman = quizData.gender === "mulher"
      switch (type) {
        case "cardio":
          return isWoman ? "/images/female-cardio-real.webp" : "/images/male-cardio-real.webp"
        case "pullups":
          return isWoman ? "/images/female-pullup-real.webp" : "/images/male-pullup-real.webp"
        case "yoga":
          return isWoman ? "/images/female-stretching-real.webp" : "/images/male-stretching-real.webp"
        default:
          return isWoman ? "/images/female-cardio-real.webp" : "/images/male-cardio-real.webp"
      }
    }
    const getSVGFallback = () => {
      const illustrations = {
        cardio: (
          <svg viewBox="0 0 200 200" className={className}>
            <defs>
              <linearGradient id="bodyGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#D4A574" />
                <stop offset="100%" stopColor="#B8956A" />
              </linearGradient>
            </defs>
            <ellipse cx="100" cy="40" rx="15" ry="18" fill="url(#bodyGradient)" />
            <circle cx="100" cy="25" r="12" fill="url(#bodyGradient)" />
            <rect x="85" y="55" width="30" height="40" rx="15" fill="url(#bodyGradient)" />
            <ellipse cx="70" cy="65" rx="8" ry="20" fill="url(#bodyGradient)" transform="rotate(-30 70 65)" />
            <ellipse cx="130" cy="65" rx="8" ry="20" fill="url(#bodyGradient)" transform="rotate(30 130 65)" />
            <ellipse cx="90" cy="120" rx="8" ry="25" fill="url(#bodyGradient)" transform="rotate(-20 90 120)" />
            <ellipse cx="110" cy="120" rx="8" ry="25" fill="url(#bodyGradient)" transform="rotate(20 110 120)" />
            <rect x="85" y="85" width="30" height="20" rx="3" fill="#4A90A4" />
            <ellipse cx="85" cy="155" rx="12" ry="6" fill="#84CC16" />
            <ellipse cx="115" cy="155" rx="12" ry="6" fill="#84CC16" />
            <path d="M 60 80 Q 50 85 55 90" stroke="#84CC16" strokeWidth="2" fill="none" />
            <path d="M 140 80 Q 150 85 145 90" stroke="#84CC16" strokeWidth="2" fill="none" />
          </svg>
        ),
        pullups: (
          <svg viewBox="0 0 200 200" className={className}>
            <defs>
              <linearGradient id="bodyGradient2" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#D4A574" />
                <stop offset="100%" stopColor="#B8956A" />
              </linearGradient>
            </defs>
            <rect x="50" y="20" width="100" height="8" rx="4" fill="#666" />
            <circle cx="100" cy="45" r="12" fill="url(#bodyGradient2)" />
            <rect x="85" y="55" width="30" height="50" rx="15" fill="url(#bodyGradient2)" />
            <ellipse cx="85" cy="40" rx="6" ry="18" fill="url(#bodyGradient2)" />
            <ellipse cx="120" cy="40" rx="6" ry="18" fill="url(#bodyGradient2)" />
            <ellipse cx="90" cy="130" rx="8" ry="20" fill="url(#bodyGradient2)" transform="rotate(20 90 130)" />
            <ellipse cx="110" cy="130" rx="8" ry="20" fill="url(#bodyGradient2)" transform="rotate(-20 110 130)" />
            <rect x="85" y="95" width="30" height="20" rx="3" fill="#4A90A4" />
            <ellipse cx="85" cy="155" rx="10" ry="5" fill="#84CC16" />
            <ellipse cx="115" cy="155" rx="10" ry="5" fill="#84CC16" />
          </svg>
        ),
        yoga: (
          <svg viewBox="0 0 200 200" className={className}>
            <defs>
              <linearGradient id="bodyGradient4" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#D4A574" />
                <stop offset="100%" stopColor="#B8956A" />
              </linearGradient>
            </defs>
            <rect x="40" y="140" width="120" height="8" rx="4" fill="#8B4513" />
            <circle cx="100" cy="60" r="12" fill="url(#bodyGradient4)" />
            <rect x="85" y="70" width="30" height="35" rx="15" fill="url(#bodyGradient4)" />
            <ellipse cx="85" cy="85" rx="6" ry="15" fill="url(#bodyGradient4)" transform="rotate(-20 85 85)" />
            <ellipse cx="115" cy="85" rx="6" ry="15" fill="url(#bodyGradient4)" transform="rotate(20 115 85)" />
            <ellipse cx="85" cy="120" rx="12" ry="8" fill="url(#bodyGradient4)" transform="rotate(30 85 120)" />
            <ellipse cx="115" cy="120" rx="12" ry="8" fill="url(#bodyGradient4)" transform="rotate(-30 115 120)" />
            <rect x="85" y="95" width="30" height="15" rx="3" fill="#4A90A4" />
            <circle cx="100" cy="80" r="3" fill="#D4A574" />
            <circle cx="60" cy="50" r="2" fill="#84CC16" opacity="0.7" />
            <circle cx="140" cy="45" r="2" fill="#84CC16" opacity="0.7" />
            <circle cx="70" cy="40" r="1.5" fill="#84CC16" opacity="0.5" />
          </svg>
        ),
      }
      return illustrations[type as keyof typeof illustrations]
    }
    return (
      <div className="flex justify-center">
        <img
          src={getExerciseImage() || "/placeholder.svg"}
          alt={`${type} exercise`}
          className={`${className} object-contain`}
          onError={(e) => {
            e.currentTarget.style.display = "none"
            e.currentTarget.nextElementSibling.style.display = "block"
          }}
        />
        <div style={{ display: "none" }}>{getSVGFallback()}</div>
      </div>
    )
  }

  const getBodyFatImage = () => {
    const isMale = quizData.gender === "homem"

    if (isMale) {
      // Male images: mone.webp to meight.webp
      if (quizData.bodyFat <= 10) return "/images/mone.webp"
      if (quizData.bodyFat <= 15) return "/images/mtwo.webp"
      if (quizData.bodyFat <= 20) return "/images/mthree.webp"
      if (quizData.bodyFat <= 25) return "/images/mfour.webp"
      if (quizData.bodyFat <= 30) return "/images/mfive.webp"
      if (quizData.bodyFat <= 35) return "/images/msix.webp"
      if (quizData.bodyFat <= 39) return "/images/mseven.webp"
      return "/images/meight.webp"
    } else {
      // Female images: bodyfat-one.webp to bodyfat-eight.webp
      const imagePath =
        quizData.bodyFat <= 10
          ? "/images/bodyfat-one.webp"
          : quizData.bodyFat <= 15
            ? "/images/bodyfat-two.webp"
            : quizData.bodyFat <= 20
              ? "/images/bodyfat-three.webp"
              : quizData.bodyFat <= 25
                ? "/images/bodyfat-four.webp"
                : quizData.bodyFat <= 30
                  ? "/images/bodyfat-five.webp"
                  : quizData.bodyFat <= 35
                    ? "/images/bodyfat-six.webp"
                    : quizData.bodyFat <= 39
                      ? "/images/bodyfat-seven.webp"
                      : "/images/bodyfat-eight.webp"

      return imagePath
    }
  }

  const getBodyFatRange = () => {
    if (quizData.bodyFat <= 10) return "5-10%"
    if (quizData.bodyFat <= 15) return "11-15%"
    if (quizData.bodyFat <= 20) return "16-20%"
    if (quizData.bodyFat <= 25) return "21-25%"
    if (quizData.bodyFat <= 30) return "26-30%"
    if (quizData.bodyFat <= 35) return "31-35%"
    if (quizData.bodyFat <= 39) return "36-39%"
    return ">40%"
  }

  const canProceed = () => {
    switch (currentStep) {
      case 1:
        return quizData.gender !== ""
      case 2:
        return quizData.bodyType !== ""
      case 3:
        return quizData.goal.length > 0
      case 4:
        return quizData.weightChangeType !== ""
      // </CHANGE>
      case 5: // Updated from 4
        return quizData.bodyFat !== 0
      case 6: // Updated from 5
        return quizData.problemAreas.length > 0
      case 7: // Updated from 6. Sweets Frequency
        return quizData.diet !== ""
      case 8: // Updated from 7. Alcohol Frequency
        return quizData.sugarFrequency.length > 0
      case 9: // Updated from 8. Water Intake
        return quizData.alcoholFrequency !== undefined && quizData.alcoholFrequency !== ""
      case 10: // Updated from 9. Age
        return quizData.waterIntake !== ""
      case 11: {
        const height = Number(normalizeHeight(quizData.height))
        const weight = Number(quizData.weight)
        const target = Number(quizData.targetWeight)
        return Number.isInteger(quizData.age) && quizData.age >= 16 && quizData.age <= 80
          && Number.isFinite(height) && height >= 50 && height <= 250
          && Number.isFinite(weight) && weight >= 1 && weight <= 500
          && Number.isFinite(target) && target >= 1 && target <= 500
      }
      case 15:
        return Boolean(quizData.strengthTraining)
      case 16:
        return Boolean(quizData.cardioFeeling && quizData.strengthFeeling && quizData.stretchingFeeling)
      case 19: // Updated from 18. Additional Goals
        // Allow proceeding even if no previous problems are selected, as user can select "Não tenho"
        return true
      case 20: // Updated from 19. Equipment
        return quizData.additionalGoals.length > 0
      case 21: // Updated from 20. Workout Time
        return quizData.equipment.length > 0
      case 22: // Updated from 21. Food Preferences
        return quizData.workoutTime !== ""
      case 23:
        return calendarDays.length >= 1 && calendarDays.length <= 7
      case 24: // Updated from 22. Allergies
        // Allow proceeding if "Let Mad Muscles Choose" is true or if at least one food preference is selected
        return quizData.letMadMusclesChoose || Object.values(quizData.foodPreferences).some((arr) => arr.length > 0)
      case 25: // Updated from 23. Allergy Details (only if allergies is 'sim')
        return quizData.allergies !== ""
      case 26: // Updated from 24. Supplement Interest
        return quizData.allergies === "sim" && Boolean(quizData.allergyDetails.trim())
      case 27: // Updated from 25. Supplement Recommendation
        return quizData.wantsSupplement !== ""
      case 28:
        return Boolean(quizData.name.trim()) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lockedAccountEmail || quizData.email.trim())
      case 30: // Final submit
        // Training days per week is now handled by step 23.
        // This step is now the final submit.
        return true

      // </CHANGE>
      default:
        return true
    }
  }

  const phaseOf=(step:number)=>step<=6?0:step<=11?1:step<=23?2:step<=28?3:4
  const phases=["Seu perfil","Hábitos e medidas","Sua rotina","Seu plano","Tudo pronto"]
  const phase=currentStep===30&&showPaper?3:phaseOf(currentStep)
  // Entry is present on the first render and dismisses automatically;
  // neither authentication nor loading old responses waits on this animation.
  useEffect(()=>{
    if(typeof window.matchMedia==="function"&&window.matchMedia("(prefers-reduced-motion: reduce)").matches){
      setChapterOverlay(null);return
    }
    const timer=window.setTimeout(()=>setChapterOverlay(previous=>previous===0?null:previous),1250)
    return ()=>window.clearTimeout(timer)
  },[])
  // Further chapters only play on a forward phase change, never on back.
  // Layout effects commit the opaque overlay before the browser can paint
  // the newly rendered question; the canonical navigation remains unchanged.
  useLayoutEffect(()=>{
    const previous=chapterLast.current
    chapterLast.current=phase
    if(previous===null)return
    if(phase<=previous){setChapterOverlay(null);return}
    if(typeof window.matchMedia==="function"&&window.matchMedia("(prefers-reduced-motion: reduce)").matches){setChapterOverlay(null);return}
    setChapterOverlay(phase)
    const timer=window.setTimeout(()=>setChapterOverlay(null),1250)
    return ()=>window.clearTimeout(timer)
  },[phase])

  // Observe the visible screen after the chapter overlay has cleared. This
  // additive schema never changes the existing canonical or Pixel events.
  useEffect(()=>{
    if(chapterOverlay!==null&&(chapterOverlay!==0||(currentStep===1&&!quizData.gender)))return
    const frame=requestAnimationFrame(()=>{
      if(document.querySelector('.chapter-transition')||!sessionIdRef.current)return
      const visible=actualQuizScreen(currentStep,measurePart,checkpoint,showPaper)
      if(!visible||lastActualScreenRef.current===visible.id)return
      lastActualScreenRef.current=visible.id
      const body=JSON.stringify({sessionId:sessionIdRef.current,step:visible.canonicalStep,flowVersion:QUIZ_FLOW_VERSION,event:'screen',screenVersion:PREMIUM_SCREEN_VERSION,screenId:visible.id,screenSequence:++screenSequenceRef.current})
      const send=()=>fetch('/api/track-quiz-step',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,body})
      void send().then(r=>{if(r.status>=500) void send().catch(()=>{})}).catch(()=>{void send().catch(()=>{})})
    })
    return()=>cancelAnimationFrame(frame)
  },[currentStep,measurePart,checkpoint,showPaper,chapterOverlay,quizData.gender])

  const sex=quizData.gender==="mulher"?"female":"male"
  const art=(name:string)=>"/images/"+name+".webp"
  const heading=(title:string,desc?:string,kicker=phases[phase],center=false)=><QuizHeading title={title} desc={desc} kicker={kicker} center={center}/>
  const options=(rows:VisualOption[],selected:string|string[],onSelect:(value:string)=>void,layout="",multi=false)=><VisualOptions options={rows} selected={selected} onSelect={onSelect} layout={layout} multi={multi}/>
  const choose=(field:keyof QuizData,value:string)=>{updateQuizData(field,value);if(currentStep===10)setMeasurePart("age");nextStep()}
  const toggle=(field:"problemAreas"|"previousProblems"|"additionalGoals"|"equipment",value:string,exclusive?:string)=>{
    const values=quizData[field]
    if(exclusive&&value===exclusive&&field!=="problemAreas"){updateQuizData(field,[value]);nextStep();return}
    updateQuizData(field,value===exclusive?(values.includes(value)?[]:[value]):values.includes(value)?values.filter(v=>v!==value):[...values.filter(v=>v!==exclusive),value])
  }
  const validMeasures=()=>{
    if(measurePart==="age")return Number.isInteger(quizData.age)&&quizData.age>=16&&quizData.age<=80
    if(measurePart==="height"){const h=Number(normalizeHeight(quizData.height));return Number.isFinite(h)&&h>=50&&h<=250}
    return canProceed()
  }
  const completeContact=()=>{
    if(!canProceed())return
    updateQuizData("name",quizData.name.trim())
    updateQuizData("email",lockedAccountEmail||quizData.email.trim())
    setShowPaper(true)
    nextStep()
  }
  const continueVisual=()=>{
    if(isSubmitting)return
    if(checkpoint!==null){continueCheckpoint();return}
    if(currentStep===11){
      if(!validMeasures())return
      if(measurePart==="age"){setMeasurePart("height");return}
      if(measurePart==="height"){setMeasurePart("weights");return}
      const calculatedTime=calculateTimeToGoal()
      updateQuizData("height",normalizeHeight(quizData.height))
      updateQuizData("timeToGoal",calculatedTime)
      nextStep();return
    }
    if(currentStep===28){completeContact();return}
    if(currentStep===30){if(showPaper){setShowPaper(false);return}void handleSubmit();return}
    if(canProceed())nextStep()
  }
  const backVisual=()=>{
    if(isSubmitting)return
    if(checkpoint!==null){prevStep();return}
    if(currentStep===1){return}
    if(currentStep===11&&measurePart!=="age"){setMeasurePart(measurePart==="weights"?"height":"age");return}
    if(currentStep===30&&!showPaper){setShowPaper(true);return}
    if(currentStep===15)setMeasurePart("weights")
    prevStep()
  }
  const selectedDayCount=calendarDays.length
  const goalsLabel=quizData.goal.map(v=>GOALS[v]||v).join(" · ")
  const dietLabel=DIETS[quizData.diet]||"A definir"
  const workoutLabel=TIMES[quizData.workoutTime]||"A definir"
  const equipmentLabel=quizData.equipment.map(v=>EQUIP[v]||v).join(" · ")
  const deadline=goalPlanningScenario({current:quizData.weight,target:quizData.targetWeight,direction:goalDirection(quizData.goal),age:quizData.age,height:quizData.height,experience:quizData.strengthTraining||quizData.experience,weightUnit:quizData.weightUnit})
  const mismatch=quizData.goal.includes("ganhar-massa")!==quizData.goal.includes("perder-peso")&&((quizData.goal.includes("ganhar-massa")&&Number(quizData.targetWeight)<Number(quizData.weight))||(quizData.goal.includes("perder-peso")&&Number(quizData.targetWeight)>Number(quizData.weight)))
  const renderPaper=()=>{
    const favorites=Object.values(quizData.foodPreferences).flat()
    const favoriteLabel=(favorites.slice(0,5).join(", ")+(favorites.length>5?" + "+(favorites.length-5):""))||"Deixar o FitGoal escolher"
    const line=(row:number,label:string,content:ReactNode,extra?:ReactNode)=><div className="paper-line" style={{"--row":row} as CSSProperties}><span>{label}</span>{content}{extra}</div>
    return <div className="paper-scene"><div className="paper-scene-title"><span>SEU PERFIL</span><h1>{quizData.name.trim()||"Sua ficha"}, sua ficha ganhou forma.</h1><p>Um ponto de partida, do seu jeito.</p></div><div className="paper-stage v3-paper"><div className="paper-sheet"><div className="paper-clip" aria-hidden="true"/><div className="paper-head"><div className="paper-logo"><img src="/brand/logo-primary.svg" alt="FitGoal"/></div><div className="paper-head-right"><span>RESUMO DO PERFIL<br/><b>{new Date().toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit"})}</b></span><div className="paper-model-thumb"><img className="paper-model" src={art(sex==="female"?"wbody":"body")} alt="Modelo ilustrativo FitGoal"/></div></div></div><div className="paper-rule"/>
    {line(1,"NOME",<strong className="paper-name">{quizData.name}</strong>,<small className="paper-extra"><b>E-mail:</b> {lockedAccountEmail||quizData.email}</small>)}
    {line(2,"OBJETIVO",<strong>{goalsLabel}</strong>)}
    {line(3,"PESO ATUAL → DESEJADO",<strong>{quizData.weight} kg → {quizData.targetWeight} kg</strong>,deadline?.kind==="weight"?<small className="paper-extra"><b>Prazo estimado:</b> {deadline.label} · provisório</small>:null)}
    {line(4,"MINHA SEMANA",<div className="paper-days">{["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"].map((day,i)=><div className={calendarDays.includes(i)?"chosen":""} key={day} style={{"--day":i} as CSSProperties}><span>{day}</span><i>{calendarDays.includes(i)?pic("check"):"–"}</i></div>)}</div>)}
    {line(5,"TREINO",<strong>{workoutLabel} · {equipmentLabel}</strong>)}
    {line(6,"ALIMENTAÇÃO E PREFERÊNCIAS",<strong>{dietLabel}</strong>,<small>{favoriteLabel}</small>)}
    {line(7,"AJUSTES",<strong>{quizData.allergies==="sim"?"Restrições informadas":"Sem restrições indicadas"} · {quizData.wantsSupplement==="sim"?"Considerar suplementos":"Sem suplementos"}</strong>)}
    <div className="paper-bottom"><span>FITGOAL / HAL</span><span className="paper-sign">Sua jornada</span><span className="paper-preview-stamp">FITGOAL<br/><b>PERFIL</b></span></div><p className="paper-disclaimer">Resumo das suas escolhas. Não é uma avaliação clínica nem um plano gerado.</p></div></div></div>
  }
  const renderStep=()=>{
    switch(currentStep){
      case 1:return <>{heading("Qual é o seu gênero?",undefined,"SEU PERFIL",true)}{options([{value:"homem",label:"Homens",art:art("male-gender-icon")},{value:"mulher",label:"Mulheres",art:art("female-gender-icon")}],quizData.gender,v=>choose("gender",v),"two art-list art-gender")}</>
      case 2:return <>{heading("Qual imagem mais se aproxima do seu perfil?","Escolha uma referência visual. Ela não determina seu potencial físico.")}{options([{value:"ectomorfo",label:"Ectomorfo",desc:"Estrutura mais estreita",art:art(sex+"-ectomorph-real-new")},{value:"mesomorfo",label:"Mesomorfo",desc:"Estrutura intermediária",art:art(sex+"-mesomorph-real-new")},{value:"endomorfo",label:"Endomorfo",desc:"Estrutura mais ampla",art:art(sex+"-endomorph-real-new")}],quizData.bodyType,v=>choose("bodyType",v),"two art-list art-bodyType")}</>
      case 3:return <>{heading("O que você quer conquistar?","Escolha os objetivos que fazem sentido para você. Pode selecionar mais de um.")}{options(Object.entries(GOALS).map(([value,label],i)=>({value,label,art:art(["calories-icon",sex==="female"?"slim-body-icon":"body-icon","better-health-icon","training-icon"][i])})),quizData.goal,v=>handleArrayUpdate("goal",v,!quizData.goal.includes(v)),"two art-list art-goals",true)}</>
      case 4:return <>{heading("Como seu peso costuma variar?","Pense na sua experiência. A resposta ajuda a entender suas preferências e histórico.")}{options([{value:"gain-fast-lose-slow",label:"Ganho peso rápido, mas perco devagar",icon:pic("rise","custom")},{value:"gain-lose-easily",label:"Ganho e perco peso facilmente",icon:pic("cycle","custom")},{value:"struggle-to-gain",label:"Tenho dificuldade para ganhar peso ou músculos",icon:pic("hard","custom")}].map(o=>({...o,extra:"tendency-color"})),quizData.weightChangeType,v=>choose("weightChangeType",v))}</>
      case 5:return <>{heading("Tem uma estimativa de gordura corporal?","Se souber, indique uma faixa aproximada. A ilustração é apenas visual, não mede nem diagnostica.","ESTIMATIVA OPCIONAL")}<div className="range-card fat-original"><div className="fat-image-stage"><div className="fat-glow"/><img className="fat-model" src={getBodyFatImage()} alt="Modelo ilustrativo FitGoal"/></div><div className="range-display"><strong>{bodyFatUnknown?"—":getBodyFatRange()}</strong><span>estimativa</span></div><input type="range" min="5" max="45" step="1" value={quizData.bodyFat} aria-label="Percentual aproximado de gordura corporal" onChange={e=>{setBodyFatUnknown(false);updateQuizData("bodyFat",Number(e.target.value))}}/><div className="range-labels"><span>5%</span><span>45%</span></div><div className="range-pick"><button type="button" className={bodyFatUnknown?"selected":""} onClick={()=>{setBodyFatUnknown(true);updateQuizData("bodyFat",initialQuizData.bodyFat)}}>Não sei informar</button></div><p className="range-desc">{bodyFatUnknown?"Usaremos a referência inicial ilustrativa da plataforma, não uma medição.":"Imagens ilustrativas, não são uma medição corporal."}</p></div></>
      case 6:return <>{heading("Quais regiões quer priorizar?","Selecione uma ou várias. Isso indica preferência de treino, não define seu corpo.")}<div className="body-map real-body-map"><div className="body-visual"><FocusFigure female={sex==="female"} areas={quizData.problemAreas}/></div><div className="body-picks">{options(FOCUS_REGIONS.map(v=>({value:v,label:v,icon:pic("target")})),quizData.problemAreas,v=>toggle("problemAreas",v,"Tudo"),"",true)}<p className="focus-count">{quizData.problemAreas.length} região(ões) selecionada(s)</p></div></div></>
      case 7:return <>{heading("Você segue alguma dessas dietas?","Sua rotina e escolhas importam. Selecione o tipo que já segue ou prefere.")}{options(Object.entries(DIETS).map(([value,label],i)=>({value,label,desc:["Sem carne ou peixe","Sem alimentos de origem animal","Poucos carboidratos, mais gorduras","Vegetais, grãos, peixes e azeite","Não sigo uma dieta específica"][i],icon:emoji(["🌱","🌿","🥑","🫒","🍽️"][i]),extra:"emoji-option"})),quizData.diet,v=>choose("diet",v))}</>
      case 8:case 9:{const sweets=currentStep===8;return <>{heading(sweets?"Qual a frequência de consumo de doces?":"Com que frequência consome álcool?",sweets?"Aqui não existe certo ou errado. Queremos entender seus hábitos.":"Essa informação contextualiza sua rotina alimentar.")}{options(["esporadicamente","com-frequencia","todos-dias","nao-consumo"].map((value,i)=>({value,label:["Às vezes","Com frequência","Todos os dias","Não consumo"][i],icon:emoji((sweets?["🍬","🍭","🍫","🚫"]:["🍻","🥂","🍷","🚫"])[i]),extra:"emoji-option"})),sweets?quizData.sugarFrequency:quizData.alcoholFrequency||"",v=>{if(sweets){updateQuizData("sugarFrequency",[v]);nextStep()}else choose("alcoholFrequency",v)})}</>}
      case 10:return <>{heading("Quanta água costuma beber por dia?","Considere o volume aproximado de água na sua rotina.")}{options(["menos-2","2-6","6-10","mais-10"].map((value,i)=>({value,label:["Menos de 2 copos","2 a 6 copos","7 a 10 copos","Mais de 10 copos"][i],desc:["Até 0,5 L","0,5 a 1,5 L","1,5 a 2,5 L","Mais de 2,5 L"][i],icon:pic(["waterGlass","waterDrop","waterBottle","waterPitcher"][i],"line"),extra:"color-water-option"})),quizData.waterIntake,v=>choose("waterIntake",v))}</>
      case 11:return <>{heading(measurePart==="age"?"Qual é a sua data de nascimento?":measurePart==="height"?"Qual a sua altura?":"Qual é seu peso atual e desejado?",measurePart==="age"?"Usamos somente a idade nesta experiência.":measurePart==="height"?"Ajuste o valor arrastando a régua ou digitando.":"Informe os dois valores. O progresso não se resume ao peso na balança.",measurePart==="age"?"SOBRE VOCÊ":"SUAS MEDIDAS")}<MeasuresStep part={measurePart} age={quizData.age} height={quizData.height} weight={quizData.weight} targetWeight={quizData.targetWeight} gender={quizData.gender} onAge={v=>updateQuizData("age",v)} onHeight={v=>updateQuizData("height",v)} onWeight={v=>updateQuizData("weight",v)} onTargetWeight={v=>updateQuizData("targetWeight",v)}/>{measurePart==="weights"&&mismatch&&<p className="weight-warning" role="status">Objetivo e pesos indicam direções diferentes. Você pode seguir; não exibiremos prazo estimado.</p>}</>
      case 15:return <>{heading("Qual é seu nível de experiência com treinos?","Pense no quanto você já conhece e pratica atividade física.")}{options([{value:"beginner",label:"Iniciante",desc:"Menos de 6 meses",icon:pic("plate","custom"),extra:"experience-color experience-color-0"},{value:"intermediate",label:"Intermediário",desc:"6 meses a 2 anos",icon:pic("dumbbell"),extra:"experience-color experience-color-1"},{value:"advanced",label:"Avançado",desc:"Mais de 2 anos",icon:<span className="color-emoji v13-native-arm">💪</span>,extra:"experience-color experience-color-2"}],quizData.strengthTraining||"",v=>choose("strengthTraining",v))}</>
      case 16:return <>{heading("Quais movimentos você prefere?","Escolha como se sente em relação a cada tipo de atividade. O plano deve respeitar suas preferências.")}{([{field:"cardioFeeling",nested:"cardio",label:"Cardio",image:"cardio",negative:"avoid"},{field:"strengthFeeling",nested:"pullups",label:"Flexões",image:"pullup",negative:"modify"},{field:"stretchingFeeling",nested:"yoga",label:"Alongamento",image:"stretching",negative:"skip"}] as const).map(({field,nested,label,image,negative})=><div key={field} className="preference-group real-preference"><div className="preference-hero"><img className="preference-model" src={art(sex+"-"+image+"-real")} alt={"Ilustração "+label}/><h3>{label}</h3></div><div className="segmented">{["love","neutral",negative].map((value,i)=><button key={value} type="button" aria-pressed={quizData[field]===value} className={quizData[field]===value?"selected":""} onClick={()=>{updateQuizData(field,value);updateExercisePreference(nested,value)}}>{["Gosto","Neutro","Não gosto"][i]}</button>)}</div></div>)}</>
      case 19:return <>{heading("O que mais dificultou sua evolução antes?","Pode escolher mais de uma opção ou pular se já se sentir bem com sua rotina.")}{options(["no-motivation","no-plan","too-hard","bad-training","no-problems"].map((value,i)=>({value,label:["Falta de motivação","Não tinha plano claro","Meus treinos eram muito difíceis","Treinamento ruim","Não tive dificuldades"][i],icon:pic(["bolt","brain","dumbbell","info","check"][i])})),quizData.previousProblems,v=>toggle("previousProblems",v,"no-problems"),"",true)}</>
      case 20:return <>{heading("O que mais você quer melhorar?","Defina prioridades além do treino e da alimentação.")}{options(["better-sleep","feel-healthier","reduce-stress","increase-energy","none"].map((value,i)=>({value,label:["Melhorar o sono","Ter mais saúde","Reduzir estresse","Mais energia","Nenhuma das acima"][i],icon:pic(["sleep","heart","brain","bolt","check"][i])})),quizData.additionalGoals,v=>toggle("additionalGoals",v,"none"),"two",true)}</>
      case 21:return <>{heading("Quais equipamentos estão disponíveis?","Escolha os recursos que tem à disposição. Pode combinar opções.")}{options(Object.entries(EQUIP).map(([value,label],i)=>({value,label,desc:["Máquinas, barras, pesos e acessórios",undefined,"Treino sem equipamentos"][i],icon:i===2?pic("bodyweight","custom"):pic(i===0?"gym":"dumbbell"),extra:"routine-color routine-color-"+i})),quizData.equipment,v=>toggle("equipment",v),"",true)}</>
      case 22:return <>{heading("Quanto tempo pode dedicar ao treino?","Escolha um tempo realista para sua agenda.")}{options(Object.entries(TIMES).map(([value,label],i)=>({value,label,desc:["Sessão mais curta","Tempo intermediário","Sessão mais completa","Tempo mais amplo"][i],icon:pic("clock"),extra:"routine-color routine-color-"+i})),quizData.workoutTime,v=>choose("workoutTime",v),"two")}</>
      case 23:return <>{heading("Em quais dias da semana você pode treinar?","Selecione de 1 a 7 dias. A quantidade representa sua frequência semanal.","ROTINA SEMANAL")}<CalendarStep days={calendarDays} onDaysChange={updateTrainingWeekdays} workoutTime={quizData.workoutTime} equipment={quizData.equipment}/></>
      case 24:{const group=FOOD_GROUPS[foodCategory],chosen=quizData.foodPreferences[group.key];const count=Object.values(quizData.foodPreferences).flat().length;return <>{heading("Quais alimentos você prefere?","Escolha seus favoritos, se quiser. Não marcar um alimento não significa restringi-lo.","PREFERÊNCIAS ALIMENTARES")}<div className="food-groups food-compact food-simple"><div className="food-diet-note"><span>Seu estilo</span><b>{quizData.diet==="nao-sigo"?"Sem dieta específica":dietLabel}</b><button type="button" className="food-edit-diet" onClick={()=>setCurrentStep(7)}>Editar</button></div><button type="button" className={"food-chip delegate-chip "+(quizData.letMadMusclesChoose?"selected":"")} aria-pressed={!!quizData.letMadMusclesChoose} onClick={()=>updateQuizData("letMadMusclesChoose",!quizData.letMadMusclesChoose)}><span>{pic("check")}</span><span><b>Sem favoritos específicos</b><small>Deixar o FitGoal escolher</small></span></button><div className="food-category-heading"><span>CATEGORIAS</span><small>Escolha um grupo</small></div><div className="food-category-tabs" role="tablist" aria-label="Categorias de alimentos">{FOOD_GROUPS.map((g,i)=><button key={g.key} type="button" role="tab" aria-selected={i===foodCategory} className={i===foodCategory?"active":""} onClick={()=>setFoodCategory(i)}><span className="food-category-glyph">{pic(g.icon,"line")}</span><span>{g.label}</span>{quizData.foodPreferences[g.key].length>0&&<i className="food-cat-count">{quizData.foodPreferences[g.key].length}</i>}</button>)}</div><div className="food-category-card" role="tabpanel"><div className="food-options-heading"><span>ALIMENTOS</span><small>{group.label}</small></div><div className="food-chips">{group.items.map(item=><button type="button" key={item} className={"food-chip "+(chosen.includes(item)?"selected":"")} aria-pressed={chosen.includes(item)} onClick={()=>updateQuizData("foodPreferences",{...quizData.foodPreferences,[group.key]:chosen.includes(item)?chosen.filter(f=>f!==item):[...chosen,item]})}>{chosen.includes(item)&&pic("check")}{item==="Carne moida"?"Carne moída":item}</button>)}</div></div><p className="food-total">{count} favorito(s) escolhidos em todas as categorias. Restrições vêm na próxima etapa.</p></div></>}
      case 25:return <>{heading("Tem alergias ou restrições alimentares?","É importante considerar os alimentos que você precisa evitar.")}{options([{value:"sim",label:"Sim",desc:"Tenho algo que preciso evitar",icon:<svg className="yes-no-glyph yes" viewBox="0 0 24 24"><path d="M4.5 12.5L9.5 17 20 6.5"/></svg>,extra:"yes-no-option"},{value:"nao",label:"Não",desc:"Não tenho restrições conhecidas",icon:<svg className="yes-no-glyph no" viewBox="0 0 24 24"><path d="M6 6L18 18M18 6L6 18"/></svg>,extra:"yes-no-option"}],quizData.allergies,v=>{updateQuizData("allergies",v);if(v==="nao")updateQuizData("allergyDetails","");markInteraction();setCurrentStep(v==="sim"?26:27)},"two")}</>
      case 26:return <>{heading("Quais alimentos precisa evitar?","Informe alergias, intolerâncias e demais restrições alimentares.")}<label className="text-label">Restrições alimentares<textarea className="textarea" placeholder="Ex.: amendoim, lactose, glúten..." value={quizData.allergyDetails} onChange={e=>updateQuizData("allergyDetails",e.target.value)}/></label></>
      case 27:{
        const shouldRecommendHipercalorico = () => {
          // Factor 1: Low IMC (underweight)
          if (quizData.imc && quizData.imc < 18.5) {
            return true
          }

          // Factor 2: Body type is ectomorph or "magro" (thin)
          if (quizData.bodyType === "ectomorfo" || quizData.bodyType === "magro") {
            return true
          }

          // Factor 3: Goal is to gain weight/muscle mass
          const hasGainGoal = quizData.goal?.some(
            (g) =>
              g.toLowerCase().includes("ganhar") ||
              g.toLowerCase().includes("massa") ||
              g.toLowerCase().includes("muscular"),
          )

          // Factor 4: Current weight is significantly lower than target weight
          const currentWeight = Number.parseFloat(quizData.currentWeight)
          const targetWeight = Number.parseFloat(quizData.targetWeight)

          if (currentWeight && targetWeight && hasGainGoal) {
            const weightDifference = targetWeight - currentWeight
            // If needs to gain more than 3kg, recommend hypercaloric
            if (weightDifference > 3) {
              return true
            }
          }

          // Factor 5: Difficulty gaining weight (weightChange)
          if (quizData.weightChangeType === "struggle-gain") {
            return true
          }

          return false
        }

        const supplementRecommendation = shouldRecommendHipercalorico()
          ? {
            name: "Hipercalórico Growth",
            description: "Ideal para ganho de massa muscular e atingir suas calorias diárias",
          }
          : {
            name: "Whey Protein",
            description: "Ideal para ganho de massa muscular e recuperação pós-treino",
          }

        const supplementType = shouldRecommendHipercalorico() ? "hipercalorico" : "whey-protein"

return <>{heading("Quer considerar suplementos?","Exemplos: whey protein e hipercalórico. Nenhum é obrigatório.")}{options([{value:"sim",label:"Sim, pode adicionar",desc:"Considerar se for adequado",extra:"supplement-text-option"},{value:"nao",label:"Não, prefiro sem suplementos",desc:"Somente alimentos",extra:"supplement-text-option"}],quizData.wantsSupplement,v=>{updateQuizData("wantsSupplement",v);updateQuizData("recommendedSupplement",v==="sim"?supplementRecommendation.name:"");updateQuizData("supplementType",v==="sim"?supplementType:"");nextStep()},"two")}</>}
      case 28:return <>{heading("Como podemos chamar você?","Usamos estes dados para vincular suas respostas ao perfil e continuar seu cadastro.","PRIVACIDADE PRIMEIRO")}<form className="contact-card" onSubmit={e=>{e.preventDefault();completeContact()}}><div className="contact-form-badge"><span><b>Seu perfil</b><small>Vincular suas respostas ao acesso.</small></span></div><label className="text-label">Seu nome<input name="name" className="text-entry" autoComplete="name" placeholder="Seu nome" value={quizData.name} onChange={e=>updateQuizData("name",e.target.value)} required/></label><label className="text-label">E-mail<input name="email" className="text-entry" type="email" autoComplete="email" placeholder="seu@email.com" value={lockedAccountEmail||quizData.email} readOnly={Boolean(lockedAccountEmail)} onChange={e=>updateQuizData("email",e.target.value)} required/>{lockedAccountEmail&&<small>Este é o e-mail verificado da sua conta.</small>}</label><button type="submit" className="sr-only">Revisar minhas respostas</button></form><div className="privacy-card contact-text-only"><span><strong>Privacidade primeiro.</strong> Seus dados serão vinculados ao seu perfil conforme a <a className="privacy-plan-link" href="/politica-privacidade" target="_blank" rel="noopener noreferrer">Política de Privacidade</a>.</span></div></>
      case 30:return showPaper?renderPaper():<>{heading(isSubmitting?"Vinculando seu perfil…":"Revise seu perfil, antes de seguir.","Confira os principais dados que vamos usar para elaborar sua estratégia personalizada.","TUDO PRONTO")}<div className="summary-card review-compact"><span className="pill">SEU CONTEXTO</span><h2>{quizData.name||"Seu perfil"}</h2><div className="recap-preview">{[["target","Objetivo(s)",goalsLabel],["calendar","Sua semana",selectedDayCount+" dias · "+workoutLabel],["dish","Preferência alimentar",dietLabel],["scale","Medidas",quizData.height+" cm · "+quizData.weight+" → "+quizData.targetWeight+" kg"],["email","Perfil vinculado",(lockedAccountEmail||quizData.email)?"E-mail informado":"Pendente"]].map(([ic,title,val])=><div key={title} className="recap-row"><span className="option-icon">{pic(ic)}</span><span><small>{title}</small><b>{val}</b></span></div>)}</div></div>{submitError&&<p role="alert" className="weight-warning">{submitError}</p>}<details className="review-edit"><summary className="secondary">Editar respostas anteriores</summary><div className="option-list compact">{visibleSteps.filter(s=>s!==30).map(s=><button type="button" className="secondary" key={s} disabled={isSubmitting} onClick={()=>{setCheckpoint(null);setMeasurePart("age");setCurrentStep(s)}}>Etapa {s} · {getQuizPhase(s)}</button>)}</div></details><p className="paper-scene-note" role="status">{isSubmitting?"Aguarde enquanto vinculamos seu perfil.":"Você poderá conferir a proposta e escolher como acessar o FitGoal na próxima etapa."}</p></>
      default:return null
    }
  }
  const type=checkpoint!==null?"checkpoint":currentStep===11?measurePart:currentStep===5?"range":currentStep===6?"body":currentStep===16?"preferences":currentStep===23?"calendar":currentStep===24?"foods":currentStep===26?"text":currentStep===28?"contact":currentStep===30?showPaper?"paper":"review":[3,19,20,21].includes(currentStep)?"multi":"single"
  const canContinue=checkpoint!==null||currentStep===30||(currentStep===11?validMeasures():canProceed())
  // Display-only V13 numbering: split the existing canonical ID 11 into
  // three visible screens, count review but not the checkpoints, and show
  // conditional allergy details only when explicitly selected. Analytics
  // continues to use currentStep, QUIZ_CANONICAL_TOTAL, and visibleSteps.
  const visualSteps=visibleSteps.filter(step=>step!==26||quizData.allergies==="sim").flatMap(step=>step===11?[11,11.1,11.2]:[step])
  const visualStep=currentStep===11?(checkpoint===11?11.2:measurePart==="height"?11.1:measurePart==="weights"?11.2:11):currentStep===30&&showPaper?28:currentStep
  const visualPhaseOf=(step:number)=>step>=11&&step<12?1:phaseOf(step)
  const visualIndex=Math.max(1,visualSteps.indexOf(visualStep)+1)
  const phaseSteps=visualSteps.filter(step=>visualPhaseOf(step)===phase)
  const phaseProgress=checkpoint!==null||(currentStep===30&&showPaper)?100:Math.max(0,Math.min(100,(phaseSteps.indexOf(visualStep)+1)/phaseSteps.length*100))
  const continueLabel=checkpoint===11?"Vamos à rotina":checkpoint===23?"Personalizar alimentação":currentStep===11&&measurePart==="age"?(validMeasures()?"Tenho "+quizData.age+" anos":"Informe a idade"):currentStep===11&&measurePart==="height"?(validMeasures()?"Minha altura está certa":"Continuar"):currentStep===28?"Ver minha ficha":currentStep===30?showPaper?"Continuar":isSubmitting?"Salvando suas respostas…":"Ver minha estratégia":currentStep===5&&bodyFatUnknown?"Continuar sem estimativa":"Continuar"
  const multiCount=currentStep===3?quizData.goal.length:currentStep===6?quizData.problemAreas.length:currentStep===19?quizData.previousProblems.length:currentStep===20?quizData.additionalGoals.length:currentStep===21?quizData.equipment.length:0
  const foodsCount=Object.values(quizData.foodPreferences).flat().length
  const movementCount=[quizData.cardioFeeling,quizData.strengthFeeling,quizData.stretchingFeeling].filter(Boolean).length
  const hint=checkpoint!==null?"Seu perfil está sendo organizado em etapas":currentStep===5?bodyFatUnknown?"Estimativa opcional":"Faixa ilustrativa: "+getBodyFatRange():currentStep===11&&measurePart==="age"?(validMeasures()?"Somente a idade é utilizada":"Idade entre 16 e 80 anos"):currentStep===11&&measurePart==="height"?(validMeasures()?"Sua altura: "+quizData.height+" cm":"Ajuste a régua ou digite sua altura"):currentStep===11&&measurePart==="weights"?(validMeasures()?"Ambos os valores informados":"Informe os dois pesos para continuar"):currentStep===28?(canContinue?"Dados preenchidos":"Informe nome e e-mail válidos"):currentStep===30?(showPaper?"Resumo ilustrativo dos seus dados":"Confira seus dados antes de seguir"):currentStep===24?(quizData.letMadMusclesChoose?"Sem preferências específicas":foodsCount?foodsCount+" favoritos escolhidos":"Opcional · deixe o FitGoal escolher"):currentStep===23?(selectedDayCount?selectedDayCount+" "+(selectedDayCount===1?"dia de treino":"dias de treino"):"Selecione os dias que cabem na sua agenda"):currentStep===16?movementCount+" de 3 preferências escolhidas":[3,6,19,20,21].includes(currentStep)?(multiCount?multiCount+" "+(multiCount===1?"opção selecionada":"opções selecionadas"):currentStep===19?"Seleção opcional":"Selecione pelo menos uma opção"):currentStep===26?"Informe as restrições que precisam ser consideradas":canContinue?"Você pode voltar e editar suas respostas":"Escolha uma opção para continuar"
  return <div className="fitgoal-v13" data-screen={type}>
    {chapterOverlay!==null&&(chapterOverlay!==0||(currentStep===1&&!quizData.gender))&&<div key={chapterOverlay} className="chapter-transition" aria-hidden="false"><div className="chapter-transition-inner"><img src="/brand/symbol-lime.svg" alt=""/><span>CAPÍTULO {String(chapterOverlay+1).padStart(2,"0")}</span><div className="chapter-copy">{["Comece por você.","Entenda seus hábitos.","Encontre seu ritmo.","Ajuste o seu plano.","Seu perfil ganhou forma."][chapterOverlay]}</div><svg viewBox="0 0 250 28" className="chapter-stroke" aria-hidden="true"><path d="M7 22 Q94 2 241 9 M41 25 Q147 6 234 14"/></svg><button type="button" aria-label="Pular transição" onClick={()=>setChapterOverlay(null)}>Continuar</button></div></div>}
    <header className="top"><div className="brand"><img className="brand-logo" src="/brand/logo-primary.svg" alt="FitGoal"/></div><a className="privacy-plan-link" href="/politica-privacidade" target="_blank" rel="noopener noreferrer">Privacidade</a></header>
    <div className="shell">
      <aside className="sidebar" aria-label="Seu progresso"><div className="side-top"><div className="eyebrow"><span className="signal"/> SEU PONTO DE PARTIDA</div><h2>O próximo nível<br/>começa <em>com você.</em></h2><p>Treino, alimentação e rotina que fazem sentido juntos.</p></div><div className="side-graphic"><div className="orbit orbit-outer"/><div className="orbit orbit-inner"/><div className="orbit-core"><img src="/brand/symbol-lime.svg" alt=""/></div><div className="orb-point one"/><div className="orb-point two"/><div className="orb-point three"/><div className="orbit-label">MOTIVAÇÃO <b>01</b></div></div><nav className="sections">{phases.map((p,i)=><div key={p} className={"section "+(i===phase?"current":i<phase?"done":"")}><span className="section-num">{i<phase?"✓":String(i+1).padStart(2,"0")}</span><span className="section-label">{p}</span></div>)}</nav><div className="side-note"><span className="shield">✓</span><span>Suas respostas serão vinculadas ao seu perfil.</span></div></aside>
      <div className="main"><div className="quiz-wrap">
        <header className="step-head"><button type="button" className="back" disabled={currentStep===1||isSubmitting} aria-label="Voltar à etapa anterior" onClick={backVisual}><svg viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></svg></button><img className="compact-quiz-logo" src="/brand/logo-primary.svg" alt="FitGoal"/><div className="progress"><div className="progress-meta"><span id="section-title">{phases[phase]}</span><span id="step-count" aria-live="polite">{visualIndex} / {visualSteps.length}</span></div><div className="progress-segments" role="progressbar" aria-valuemin={0} aria-valuemax={visualSteps.length} aria-valuenow={visualIndex} aria-label="Progresso do quiz">{phases.map((p,i)=><span key={p} className={i<phase?"completed":""}><i style={{width:(i<phase?100:i>phase?0:phaseProgress)+"%"}}/></span>)}</div></div></header>
        <main className={"screen screen-"+type+(checkpoint!==null?" checkpoint-screen":"")} ref={questionRef} tabIndex={-1} key={currentStep+"-"+checkpoint+"-"+measurePart+"-"+showPaper} aria-label={checkpoint!==null?"Resumo das suas respostas":"Etapa "+visualIndex+": "+getQuizPhase(currentStep)}>
        {checkpoint===11?<><div className="v10-orb"><FitGoalOrb compact/></div><h1>Seu perfil está ganhando forma.</h1><p>Suas escolhas se conectam. Agora vamos organizar sua rotina de treino.</p><div className="main-goal-journey"><GoalJourney current={quizData.weight} target={quizData.targetWeight} direction={goalDirection(quizData.goal)} age={quizData.age} height={quizData.height} experience={quizData.strengthTraining||quizData.experience} weightUnit={quizData.weightUnit}/></div></>:checkpoint===23?<><RoutineCheckpoint trainingDays={quizData.trainingDays} workoutTime={quizData.workoutTime} equipment={quizData.equipment} previousProblems={quizData.previousProblems}/></>:renderStep()}
        </main>
        <footer className="footer"><div className="footer-inner"><span>{hint}</span><button type="button" className="primary" disabled={!canContinue||isSubmitting} onClick={continueVisual}><span>{continueLabel}</span>{isSubmitting?<HalLoader size={19} tone="current" />:<ArrowRight size={19}/>}</button></div></footer>
      </div></div>
    </div>
  </div>
}
