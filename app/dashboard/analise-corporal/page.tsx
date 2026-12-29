"use client"

import type React from "react"
import { ProtectedProgressPhoto } from "@/components/protected-progress-photo"

import { useState, useRef, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuthState } from "react-firebase-hooks/auth"
import { auth, db } from "@/lib/firebase"
import { collection, query, where, orderBy, onSnapshot, doc, getDoc, deleteDoc } from "firebase/firestore"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import styles from "../premium-pages.module.css"
import {
  ArrowLeft,
  AlertTriangle,
  Lightbulb,
  Upload,
  Camera,
  Sparkles,
  Settings,
  CheckCircle,
  Trash2,
  History,
  ChevronDown,
  ChevronUp,
  X,
} from "lucide-react"

type OptimizationArea = "dieta" | "treino"

type OptimizationPreview = {
  photoId: string
  area: OptimizationArea
  proposalToken: string
  changes: string[]
  partial: boolean
  kind?: "syncDietMirror"
}

interface ProgressPhoto {
  id: string
  userId: string
  photoUrl?: string
  photoType?: string
  photos?: Array<{
    photoUrl: string
    photoType: string
  }>
  analysis: {
    pontosForts?: string[] // Original property
    areasParaMelhorar?: string[] // Original property
    dicasEspecificas?: string[] // Original property
    motivacao?: string // Original property
    focoPrincipal?: string // Original property
    progressoGeral?: string // Original property
    recomendacoesTreino?: string[] // Original property
    recomendacoesDieta?: string[] // Original property
    otimizacaoNecessaria?: boolean // Original property
    otimizacoesSugeridas?: {
      dieta: {
        necessaria: boolean
        mudancas: string[]
        justificativa: string
      }
      treino: {
        necessaria: boolean
        mudancas: string[]
        justificativa: string
      }
    }
    // Updated properties
    resumoExecutivo?: string
    composicaoCorporal?: {
      percentualGorduraEstimado: string
      faixaGorduraVisual?: {min:number;max:number} | null
      observacoes: string
      pontosFortes?: string[]
      pontosAtencao?: string[]
      massaMuscular?: string // New property
    }
    avaliacaoPorAngulo?: {
      frente: string
      costas: string
      lateral: string
    }
    desenvolvimentoMuscular?: {
      pontosFortes?: Array<{
        grupo: string
        descricao: string
        percentualDesenvolvimento?: string
      }>
      areasParaMelhorar?: Array<{
        grupo: string
        descricao: string
        recomendacao?: string
      }>
    }
    ajustesSugeridosTreino?: {
      oqueManter?: string[]
      oqueMudar?: Array<{
        mudanca: string
        razao?: string
        como?: string
      }>
    }
    ajustesSugeridosDieta?: {
      avaliacaoAtual?: string
      ajustesEspecificos?: Array<{
        ajuste: string
        quantidade?: string
        redistribuicao?: string
        razao?: string
      }>
      macrosAlvo?: {
        calorias?: string
        proteina?: string
        carboidratos?: string
        gorduras?: string
      }
    }
    progressao?: {
      statusAtual?: string
      proximosPassos?: string
      expectativas?: string
      motivacao?: string
    }
    // Original properties (kept for backward compatibility or if specific parts are still used)
    gruposMusculares?: string[]
    feedbackTreino?: {
      frequenciaSugerida?: string
      tiposExercicio?: string[]
      intensidade?: string
    }
    feedbackNutricional?: {
      hidratacao?: string
      ajustesCaloricos?: string
      recomendacoesMacros?: string
    }
    progressoObservacoes?: {
      melhorias?: string[]
      mensagemMotivacional?: string
    }
    // New properties for organized display
    pontosFortes?: string[]
    pontosAMelhorar?: string[]
    sobreTreino?: string
    sobreDieta?: string
    evolucaoComparada?: {
      diasDesdeUltimaAnalise: string
      resumo: string
      melhorias?: string[]
      retrocessos?: string[]
      avaliacaoRitmo?: string
    }
    dicas?: string[]
    ajustes?: {
      necessario: boolean
      treino?: {
        status: string
        sugestoes?: string[]
      }
      dieta?: {
        status: string
        sugestoes?: string[]
      }
    }
    conclusaoGeral?: string
  }
  createdAt: any
  batchAnalysis?: boolean
  batchPhotoCount?: number
  currentPlansSnapshot?: any
  nutritionStrategy?: {
    phase: "recomposicao" | "cutting" | "bulking" | "manter" | "dados_insuficientes"
    rationale: string
    monitoring: string
    macroTargets: { calories: number; protein: number; carbs: number; fats: number } | null
    macroRationale: string | null
    weightGoalReview?: {recommended:true; rationale:string; discussion:string}
  }
  phaseNeedsReview?: boolean
  nutritionTargetRequest?: { status: "pending" | "approved" | "applied"; phase?: string }
  optimizationApplied?: boolean
  optimizationAppliedAreas?: Partial<Record<OptimizationArea, { appliedAt: string; partial?: boolean }>>
  comparison?: {
    evolucaoGeral: string
    melhorias: string[]
    motivacao: string
    notaProgresso: string
    tempoDecorrido: string
  }
}

type PhotoAngle = "front" | "back" | "side-left" | "side-right"

const photoAngles: { key: PhotoAngle; label: string }[] = [
  { key: "front", label: "Frente" },
  { key: "back", label: "Costas" },
  { key: "side-left", label: "Lado esquerdo" },
  { key: "side-right", label: "Lado direito" },
]

interface PendingPhoto {
  file: File
  preview: string
  type: PhotoAngle
}

export default function AnaliseCorporalPage() {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [user] = useAuthState(auth)
  const [photos, setPhotos] = useState<ProgressPhoto[]>([])

  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([])
  const [selectedPhotoType, setSelectedPhotoType] = useState<PhotoAngle>("front")

  const [hasConsent, setHasConsent] = useState(false)

  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [isComparing, setIsComparing] = useState(false)
  const [quizData, setQuizData] = useState<any>(null)
  const [activeTab, setActiveTab] = useState("upload")
  const [optimizationBusy, setOptimizationBusy] = useState<{ key: string; action: "preview" | "apply" | "review" } | null>(null)
  const [optimizationPreview, setOptimizationPreview] = useState<OptimizationPreview | null>(null)
  const [optimizationMessages, setOptimizationMessages] = useState<Record<string, string>>({})
  const [localAppliedOptimizations, setLocalAppliedOptimizations] = useState<Record<string, boolean>>({})
  const [localReviewRequests, setLocalReviewRequests] = useState<Record<string, boolean>>({})
  const [localPhaseRequests, setLocalPhaseRequests] = useState<Record<string, boolean>>({})


  const [expandedAnalysis, setExpandedAnalysis] = useState<string | null>(null)
  const [currentAnalysis, setCurrentAnalysis] = useState<any>(null)

  const handleDeletePhoto = async (id: string) => {
    if (!user) return

    try {
      const photoRecord = photos.find(item => item.id === id)
      const references = photoRecord?.photos?.map(p => p.photoUrl) || (photoRecord?.photoUrl ? [photoRecord.photoUrl] : [])
      const token = await user.getIdToken()
      for (const ref of new Set(references)) {
        if (!ref.startsWith("/api/progress-photo/")) continue
        const result = await fetch(ref, { method: "DELETE", headers: { Authorization: "Bearer " + token } })
        if (!result.ok && result.status !== 404) throw new Error("Não foi possível remover todas as fotos.")
      }
      await deleteDoc(doc(db, "progressPhotos", id))
      console.log("[v0] Photo deleted successfully:", id)
    } catch (error) {
      console.error("[v0] Error deleting photo:", error)
    }
  }

  // Function to load history data
  const loadHistory = async () => {
    if (!user) return

    console.log("[v0] Loading history for user:", user.uid)

    const photosQuery = query(
      collection(db, "progressPhotos"),
      where("userId", "==", user.uid),
      orderBy("createdAt", "desc"),
    )

    const unsubscribe = onSnapshot(
      photosQuery,
      (snapshot) => {
        console.log("[v0] History snapshot received, documents:", snapshot.docs.length)
        const photosData = snapshot.docs.map((doc) => {
          const data = doc.data()
          console.log("[v0] Document data:", doc.id, data)
          return {
            id: doc.id,
            ...data,
          }
        }) as ProgressPhoto[]

        console.log("[v0] Loaded photos:", photosData.length)
        setPhotos(photosData)
      },
      (error) => {
        console.error("[v0] Error loading history:", error)
      },
    )

    return unsubscribe
  }

  useEffect(() => {
    if (!user) return

    const loadQuizData = async () => {
      try {
        const userDoc = await getDoc(doc(db, "users", user.uid))
        if (userDoc.exists()) {
          setQuizData(userDoc.data().quizData || {})
        }
      } catch (error) {
        console.error("Error loading quiz data:", error)
      }
    }

    loadQuizData()
    const unsubscribeHistory = loadHistory()

    return () => {
      if (unsubscribeHistory) {
        // Ensure unsubscribeHistory is a function before calling it
        const unsubscribeFn = unsubscribeHistory
        if (typeof unsubscribeFn === "function") {
          unsubscribeFn()
        }
      }
    }
  }, [user])

  const requestOptimizationPreview = async (photoId: string, area: OptimizationArea) => {
    if (!user || optimizationBusy) return
    const key = `${photoId}:${area}`
    setOptimizationBusy({ key, action: "preview" })
    setOptimizationPreview(null)
    setOptimizationMessages(previous => ({ ...previous, [key]: "" }))
    try {
      const token = await user.getIdToken()
      const response = await fetch("/api/apply-optimization", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "preview", photoId, area }),
      })
      const result = await response.json()
      if (!response.ok || !result.success || result.status !== "preview" ||
          typeof result.proposalToken !== "string" || !Array.isArray(result.changes)) {
        throw new Error(result.error || "Não foi possível preparar a otimização.")
      }
      setOptimizationPreview({ photoId, area, proposalToken: result.proposalToken,
        changes: result.changes, partial: result.partial === true,
        kind: result.kind === "syncDietMirror" ? "syncDietMirror" : undefined })
    } catch (error) {
      setOptimizationMessages(previous => ({
        ...previous, [key]: error instanceof Error ? error.message : "Não foi possível preparar a otimização.",
      }))
    } finally {
      setOptimizationBusy(null)
    }
  }

  const confirmOptimization = async (preview: OptimizationPreview) => {
    if (!user || optimizationBusy) return
    const key = `${preview.photoId}:${preview.area}`
    setOptimizationBusy({ key, action: "apply" })
    setOptimizationMessages(previous => ({ ...previous, [key]: "" }))
    try {
      const token = await user.getIdToken()
      const response = await fetch("/api/apply-optimization", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "apply", photoId: preview.photoId, area: preview.area,
          proposalToken: preview.proposalToken }),
      })
      const result = await response.json()
      const expectedStatus = preview.kind === "syncDietMirror" ? "synced" : "applied"
      if (!response.ok || !result.success || result.status !== expectedStatus) {
        throw new Error(result.error || "Não foi possível aplicar a otimização.")
      }
      setOptimizationPreview(null)
      if (result.status === "synced") {
        setOptimizationMessages(previous => ({ ...previous, [key]: result.message || "Dieta sincronizada. Clique novamente em Aderir feedback à dieta para preparar as mudanças." }))
      } else {
        setLocalAppliedOptimizations(previous => ({ ...previous, [key]: true }))
        setOptimizationMessages(previous => ({ ...previous, [key]: "Alterações aplicadas ao plano com sucesso." }))
      }
    } catch (error) {
      setOptimizationPreview(null)
      setOptimizationMessages(previous => ({
        ...previous, [key]: error instanceof Error ? error.message : "Não foi possível aplicar a otimização.",
      }))
    } finally {
      setOptimizationBusy(null)
    }
  }

  const requestNutritionReview = async (photoId: string, acceptPhase = false) => {
    if (!user || optimizationBusy) return
    const key = `${photoId}:dieta`
    setOptimizationBusy({ key, action: "review" })
    setOptimizationPreview(null)
    setOptimizationMessages(previous => ({ ...previous, [key]: "" }))
    try {
      const token = await user.getIdToken()
      const response = await fetch("/api/apply-optimization", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "requestNutritionReview", photoId, area: "dieta", ...(acceptPhase ? { acceptPhase: true } : {}) }),
      })
      const result = await response.json()
      if (!response.ok || !result.success || result.status !== "review_requested") {
        throw new Error(result.error || "Não foi possível registrar a solicitação.")
      }
      setLocalReviewRequests(previous => ({ ...previous, [photoId]: true }))
      if (acceptPhase) setLocalPhaseRequests(previous => ({ ...previous, [photoId]: true }))
      setOptimizationMessages(previous => ({ ...previous, [key]: result.message }))
    } catch (error) {
      setOptimizationMessages(previous => ({
        ...previous, [key]: error instanceof Error ? error.message : "Não foi possível registrar a solicitação.",
      }))
    } finally {
      setOptimizationBusy(null)
    }
  }

  const renderFeedbackOptimization = (photo: ProgressPhoto, area: OptimizationArea) => {
    const key = `${photo.id}:${area}`
    const applied = Boolean(photo.optimizationAppliedAreas?.[area] || localAppliedOptimizations[key])
    const legacyApplied = photo.optimizationApplied && !photo.optimizationAppliedAreas
    const preview = optimizationPreview?.photoId === photo.id && optimizationPreview?.area === area
      ? optimizationPreview : null
    const busy = optimizationBusy?.key === key
    const message = optimizationMessages[key]
    const suggestions = photo.analysis.ajustes?.[area]?.sugestoes
    const pendingPhase = area === "dieta" && photo.nutritionTargetRequest?.status !== "approved" &&
      (Boolean(photo.nutritionTargetRequest?.phase && photo.nutritionTargetRequest.status === "pending") || localPhaseRequests[photo.id])
    const canPreview = !pendingPhase && Boolean(suggestions?.length || (area === "dieta" &&
      (photo.nutritionTargetRequest?.status === "approved" || photo.nutritionStrategy?.macroTargets)))
    if (applied || legacyApplied) {
      return (
        <p className="text-sm font-medium text-[var(--fg-accent)] flex items-center gap-2 mt-3">
          <CheckCircle className="h-4 w-4" />
          {applied ? "Alterações aplicadas" : "Avaliação antiga já marcada como otimizada"}
        </p>
      )
    }

    return (
      <div className="space-y-2 mt-3">
        {!preview && canPreview && (
          <Button
            size="sm"
            onClick={() => requestOptimizationPreview(photo.id, area)}
            disabled={Boolean(optimizationBusy)}
            className={`${styles.primaryButton} w-full whitespace-normal h-auto`}
          >
            {busy && optimizationBusy?.action === "preview" ? "Preparando alterações..." : area === "dieta" ?
              "Aderir feedback à dieta" : "Aderir feedback ao treino"}
          </Button>
        )}
        {!preview && !canPreview && (
          <p className="text-xs text-[var(--fg-muted)]">{pendingPhase ? "Aguarde a revisão da estratégia aceita antes de preparar a dieta." : "Não há alteração aplicável nesta avaliação. Confira as observações e os dados do plano antes de preparar mudanças."}</p>
        )}
        {preview && (
          <div className="space-y-4 p-4 sm:p-5 rounded-xl border border-[var(--fg-border)] bg-[var(--fg-soft)] text-[var(--fg-text)]">
            <p className="text-base font-semibold flex items-center gap-2"><Settings className="w-4 h-4 text-[var(--fg-accent)]" aria-hidden="true" />{preview.kind === "syncDietMirror" ? "Sincronizar versões da dieta" : "Prévia das alterações"}</p>
            <p className="text-xs text-[var(--fg-muted)]">
              {preview.kind === "syncDietMirror"
                ? "Confira as duas versões antes de confirmar qual será preservada. Esta etapa não adere ao feedback nem altera metas."
                : "Somente as alterações abaixo serão aplicadas. As demais sugestões exigem nova análise ou revisão."}
              {preview.partial ? " Esta prévia contempla apenas parte do feedback." : ""}
            </p>
            <div tabIndex={0} aria-label="Alterações propostas" className="space-y-3 max-h-[min(60vh,460px)] overflow-y-auto rounded-xl border border-[var(--fg-border)] bg-[var(--fg-surface)] p-3 sm:p-4 focus-visible:outline-2 focus-visible:outline-[var(--fg-accent)]">
              {preview.changes.map((change, index) => (
                <p key={index} className="text-sm leading-relaxed whitespace-pre-wrap border-b border-[var(--fg-border)] pb-3 last:border-b-0 last:pb-0 break-words">{change}</p>
              ))}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Button size="sm" variant="outline" className={`${styles.secondaryButton} flex-1 min-w-0 whitespace-normal h-auto`}
                disabled={Boolean(optimizationBusy)} onClick={() => setOptimizationPreview(null)}>
                Cancelar
              </Button>
              <Button size="sm" className={`${styles.primaryButton} flex-1 min-w-0 whitespace-normal h-auto`} disabled={Boolean(optimizationBusy)}
                onClick={() => confirmOptimization(preview)}>
                {busy ? "Aplicando..." : preview.kind === "syncDietMirror" ? "Confirmar sincronização" : "Confirmar alterações"}
              </Button>
            </div>
          </div>
        )}
        {area === "dieta" && !preview && (
          <div className="space-y-1">
            {photo.nutritionTargetRequest?.status === "approved" ? (
              <div className="space-y-2">
                <p className="text-xs text-[var(--fg-accent)]">
                  Meta revisada disponível: prepare uma nova prévia antes de confirmar.
                </p>
                <Button variant="outline" size="sm" className={`${styles.secondaryButton} w-full whitespace-normal h-auto`}
                  disabled={Boolean(optimizationBusy)} onClick={() => requestNutritionReview(photo.id)}>
                  {busy && optimizationBusy?.action === "review" ? "Registrando..." : "Solicitar nova revisão"}
                </Button>
              </div>
            ) : photo.nutritionTargetRequest?.status === "pending" || localReviewRequests[photo.id] ? (
              <p className="text-xs text-[var(--fg-muted)]">
                Solicitação de revisão registrada, aguardando avaliação profissional.
              </p>
            ) : (
              <Button variant="outline" size="sm" className={`${styles.secondaryButton} w-full whitespace-normal h-auto`}
                disabled={Boolean(optimizationBusy)} onClick={() => requestNutritionReview(photo.id)}>
                {busy && optimizationBusy?.action === "review" ? "Registrando..." : photo.nutritionStrategy?.weightGoalReview ? "Solicitar revisão da meta de peso e nutrição" : "Solicitar revisão das metas nutricionais"}
              </Button>
            )}
          </div>
        )}
        {message && <p role="status" className={styles.warning}>{message}</p>}
      </div>
    )
  }

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file || !user) return

    // Check if this photo type already exists in pending
    const existingIndex = pendingPhotos.findIndex((p) => p.type === selectedPhotoType)

    const preview = URL.createObjectURL(file)
    const newPhoto: PendingPhoto = {
      file,
      preview,
      type: selectedPhotoType,
    }

    if (existingIndex >= 0) {
      // Replace existing photo of same type
      const updated = [...pendingPhotos]
      URL.revokeObjectURL(updated[existingIndex].preview)
      updated[existingIndex] = newPhoto
      setPendingPhotos(updated)
    } else {
      // Add new photo
      setPendingPhotos([...pendingPhotos, newPhoto])
    }

    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }
  }

  const handleRemovePendingPhoto = (type: PhotoAngle) => {
    const photo = pendingPhotos.find((p) => p.type === type)
    if (photo) {
      URL.revokeObjectURL(photo.preview)
    }
    setPendingPhotos(pendingPhotos.filter((p) => p.type !== type))
  }

  const handleAnalyzePhotos = async () => {
    if (!user || pendingPhotos.length === 0) return

    setIsAnalyzing(true)
    setCurrentAnalysis(null)

    try {
      const photoToken = await user.getIdToken()
      console.log("[v0] Starting photo upload and analysis process")

      const uploadedPhotos = await Promise.all(
        pendingPhotos.map(async (photo) => {
          const formData = new FormData()
          formData.append("file", photo.file)

          console.log("[v0] Uploading photo:", photo.type)
          const uploadResponse = await fetch("/api/upload-photo", {
            method: "POST",
            headers: { Authorization: "Bearer " + photoToken },
            body: formData,
          })

          if (!uploadResponse.ok) {
            throw new Error(`Failed to upload ${photo.type} photo`)
          }

          const uploadData = await uploadResponse.json()
          console.log("[v0] Photo uploaded successfully")

          return {
            photoUrl: uploadData.photoUrl,
            photoType: photo.type,
          }
        }),
      )

      console.log("[v0] All photos uploaded, starting AI analysis")

      const analysisResponse = await fetch("/api/analyze-photos-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + photoToken },
        body: JSON.stringify({
          photos: uploadedPhotos,
          userId: user.uid,
          userQuizData: quizData,
        }),
      })

      if (!analysisResponse.ok) {
        const errorData = await analysisResponse.json()
        console.error("[v0] ❌ Analysis FAILED with status:", analysisResponse.status)
        console.error("[v0] Error details:", errorData)

        if (errorData.policyViolation) {
          alert(`❌ ${errorData.error}\n\n${errorData.details}\n\n` + "Por favor, ajuste as fotos e tente novamente.")
        } else if (errorData.parseError) {
          alert(
            `⚠️ ${errorData.error}\n\n${errorData.details}\n\n` +
              "Entre em contato com o suporte se o problema persistir.",
          )
        } else {
          alert(errorData.details || errorData.error || "Failed to analyze photos")
        }
        throw new Error(errorData.details || errorData.error || "Failed to analyze photos")
      }

      const analysisData = await analysisResponse.json()
      console.log("[v0] ✅ Analysis completed successfully")
      console.log("[v0] Real diet totals used:", analysisData.realDietTotals)

      setCurrentAnalysis(analysisData.analysis)
      pendingPhotos.forEach((photo) => URL.revokeObjectURL(photo.preview))
      setPendingPhotos([])

      setTimeout(async () => {
        await loadHistory()
        setActiveTab("history")
        alert("Análise profissional concluída! Verifique o histórico para ver os resultados detalhados.")
      }, 1000)
    } catch (error) {
      console.error("[v0] ❌ Error in analysis process:", error)
      alert(error instanceof Error ? error.message : "Erro ao analisar fotos. Tente novamente.")
    } finally {
      setIsAnalyzing(false)
    }
  }

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file || !user) return

    console.log("[v0] Starting photo upload and analysis")
    setIsAnalyzing(true)
    setCurrentAnalysis(null)

    try {
      const photoToken = await user.getIdToken()
      const formData = new FormData()
      formData.append("file", file)

      console.log("[v0] Uploading photo...")
      const uploadResponse = await fetch("/api/upload-photo", {
        method: "POST",
            headers: { Authorization: "Bearer " + photoToken },
        body: formData,
      })

      if (!uploadResponse.ok) throw new Error("Falha ao armazenar a foto com segurança")
      const { photoUrl } = await uploadResponse.json()
      console.log("[v0] Photo uploaded")

      console.log("[v0] Starting analysis with data:", {
        photoUrl,
        photoType: selectedPhotoType,
        userId: user.uid,
        userQuizData: quizData,
      })

      const analysisResponse = await fetch("/api/analyze-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + photoToken },
        body: JSON.stringify({
          photoUrl,
          photoType: selectedPhotoType,
          userId: user.uid,
          userQuizData: quizData,
        }),
      })

      const analysisResult = await analysisResponse.json()
      console.log("[v0] Analysis result:", analysisResult)

      if (analysisResult.success) {
        setCurrentAnalysis({
          ...analysisResult.analysis,
          photoUrl,
          photoType: selectedPhotoType,
          createdAt: new Date().toISOString(),
        })

        console.log("[v0] Dispatching photoAnalysisComplete event with:", analysisResult.analysis)
        const analysisEvent = new CustomEvent("photoAnalysisComplete", {
          detail: analysisResult.analysis,
        })
        window.dispatchEvent(analysisEvent)

        setIsComparing(true)
        const comparisonResponse = await fetch("/api/compare-progress", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + photoToken },
          body: JSON.JSON.stringify({
            userId: user.uid,
            currentPhotoUrl: photoUrl,
            photoType: selectedPhotoType,
          }),
        })

        const comparisonResult = await comparisonResponse.json()
        console.log("[v0] Comparison result:", comparisonResult)
      } else {
        console.log("[v0] Analysis failed:", analysisResult)
      }
    } catch (error) {
      console.error("[v0] Error during photo upload/analysis:", error)
    } finally {
      setIsAnalyzing(false)
      setIsComparing(false)
    }
  }

  const generateAIAnalysis = (type: string) => {
    const analyses = {
      front: [
        "Excelente simetria muscular! Progresso notável nos músculos do peitoral e abdômen.",
        "Boa definição muscular. Continue focando no treino de core para melhores resultados.",
        "Postura melhorou significativamente. Músculos dos ombros mais desenvolvidos.",
      ],
      back: [
        "Desenvolvimento impressionante dos músculos das costas. Latíssimo bem definido.",
        "Boa progressão na musculatura posterior. Continue com exercícios de puxada.",
        "Postura das costas excelente. Músculos trapézio bem desenvolvidos.",
      ],
      side: [
        "Redução visível de gordura abdominal. Perfil corporal mais atlético.",
        "Boa definição lateral do core. Continue com exercícios funcionais.",
        "Progresso notável na região do oblíquo. Cintura mais definida.",
      ],
    }

    const typeAnalyses = analyses[type as keyof typeof analyses]
    return typeAnalyses[Math.floor(Math.random() * typeAnalyses.length)]
  }

  const getPhotoTypeLabel = (type?: string) => {
    if (type === "side") return "Lateral (registro antigo)"
    return photoAngles.find((angle) => angle.key === type)?.label ?? "Ângulo não informado"
  }

  const getPhotoTypeColor = (_type?: string) => "bg-[#101721]/90 text-white border-white/10"

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        {/* Header */}
        <header className={styles.header}>
          <div className="min-w-0 space-y-4">
            <button type="button" onClick={() => router.back()} className={styles.backButton}>
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </button>
            <div className="flex items-start gap-3 sm:gap-4">
              <span className={styles.iconTile}><Camera size={24} aria-hidden="true" /></span>
              <div className="min-w-0">
                <h1 className={styles.headerTitle}>Análise corporal</h1>
                <p className={styles.muted}>Acompanhe sua evolução por fotos e confira as sugestões para seu plano.</p>
              </div>
            </div>
          </div>
        </header>

        {/* Tabs for Upload and History */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <div className="grid grid-cols-2 gap-1.5 max-w-lg rounded-xl p-1.5 border border-[var(--fg-border)] bg-[var(--fg-surface)]">
            <button
              onClick={() => setActiveTab("upload")}
              aria-pressed={activeTab === "upload"}
              type="button"
              className={`flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-lg px-2 sm:px-4 py-2.5 text-sm font-semibold transition-colors ${
                activeTab === "upload"
                  ? "bg-[var(--fg-action)] text-[var(--fg-action-ink)]"
                  : "text-[var(--fg-muted)] hover:bg-[var(--fg-soft)] hover:text-[var(--fg-text)]"
              }`}
            >
              <Camera className="h-4 w-4" />
              Nova avaliação
            </button>
            <button
              onClick={() => setActiveTab("history")}
              aria-pressed={activeTab === "history"}
              type="button"
              className={`flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-lg px-2 sm:px-4 py-2.5 text-sm font-semibold transition-colors ${
                activeTab === "history"
                  ? "bg-[var(--fg-action)] text-[var(--fg-action-ink)]"
                  : "text-[var(--fg-muted)] hover:bg-[var(--fg-soft)] hover:text-[var(--fg-text)]"
              }`}
            >
              <History className="h-4 w-4" />
              Histórico ({photos.length})
            </button>
          </div>

          {/* Upload Tab */}
          <TabsContent value="upload" className="space-y-6 min-w-0">
            {/* Upload Section */}
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)] items-start">
            <Card className={styles.card}>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2 text-[var(--fg-text)]">
                  <Camera className="h-5 w-5 text-[var(--fg-accent)]" />
                  <span>Enviar fotos para avaliação</span>
                </CardTitle>
                <p className="text-sm text-[var(--fg-muted)] mt-2">
                  Envie de 1 a 4 fotos. Para uma avaliação visual mais completa, recomendamos frente, costas, lado esquerdo e lado direito.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <p className="text-sm font-semibold text-[var(--fg-text)] mb-3">Tipo de foto</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2">
                    {photoAngles.map((type) => (
                      <button
                        key={type.key}
                        onClick={() => setSelectedPhotoType(type.key)}
                        type="button"
                        aria-pressed={selectedPhotoType === type.key}
                        className={`
                          min-w-0 px-2 sm:px-4 py-3 text-sm font-semibold rounded-xl border transition-colors
                          ${
                            selectedPhotoType === type.key
                              ? "bg-[var(--fg-accent-soft)] text-[var(--fg-accent)] border-[var(--fg-accent)]"
                              : "bg-[var(--fg-soft)] text-[var(--fg-muted)] border-[var(--fg-border)] hover:text-[var(--fg-text)]"
                          }
                        `}
                      >
                        {type.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-[var(--fg-muted)]">Use o lado esquerdo ou direito do seu próprio corpo.</p>
                </div>

                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isAnalyzing}
                  type="button"
                  className={`${styles.secondaryButton} w-full whitespace-normal h-auto min-h-12 border-dashed justify-center`}
                >
                  <Upload className="h-4 w-4 mr-2" />
                  Adicionar Foto {getPhotoTypeLabel(selectedPhotoType)}
                </button>

                <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileSelect} className="hidden" />

                {pendingPhotos.length > 0 && (
                  <div className="space-y-3">
                    <p className="text-sm font-medium text-[var(--fg-text)]">
                      Fotos adicionadas ({pendingPhotos.length}/4):
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {pendingPhotos.map((photo) => (
                        <div key={photo.type} className="relative">
                          <div className="aspect-[3/4] bg-[var(--fg-soft)] rounded-xl overflow-hidden border border-[var(--fg-border)]">
                            <img
                              src={photo.preview || "/placeholder.svg"}
                              alt={getPhotoTypeLabel(photo.type)}
                              className="w-full h-full object-contain"
                            />
                          </div>
                          <Badge className={`absolute bottom-2 left-2 right-2 whitespace-normal text-center justify-center ${getPhotoTypeColor(photo.type)}`}>
                            {getPhotoTypeLabel(photo.type)}
                          </Badge>
                          <Button
                            variant="destructive"
                            size="sm"
                            className="absolute top-2 right-2 bg-[#101721]/90 hover:bg-red-700 text-white size-8 rounded-lg"
                            aria-label={`Remover foto ${getPhotoTypeLabel(photo.type)}`}
                            onClick={() => handleRemovePendingPhoto(photo.type)}
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-start gap-3 p-4 bg-[var(--fg-soft)] border border-[var(--fg-border)] rounded-xl">
                      <input
                        type="checkbox"
                        id="consent-checkbox"
                        checked={hasConsent}
                        onChange={(e) => setHasConsent(e.target.checked)}
                        className="mt-1 h-4 w-4 shrink-0 accent-[var(--fg-accent)] border-[var(--fg-border)] rounded"
                      />
                      <label
                        htmlFor="consent-checkbox"
                        className="text-sm text-[var(--fg-text)] cursor-pointer"
                      >
                        Autorizo o envio das minhas fotos para análise profissional por inteligência artificial.
                        Compreendo que as imagens serão processadas de forma segura e confidencial para gerar feedback
                        personalizado sobre minha composição corporal e progresso fitness.
                      </label>
                    </div>

                    <Button
                      onClick={handleAnalyzePhotos}
                      className={`${styles.primaryButton} w-full whitespace-normal h-auto`}
                      disabled={isAnalyzing || !hasConsent}
                      size="lg"
                    >
                      {isAnalyzing ? (
                        <>
                          <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin mr-2" />
                          Analisando...
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-5 w-5 mr-2" />
                          Enviar para Análise Profissional
                        </>
                      )}
                    </Button>
                  </div>
                )}

              </CardContent>
            </Card>
            <Card className={styles.card}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base font-semibold">
                  <Lightbulb className="h-5 w-5 text-[var(--fg-accent)]" aria-hidden="true" /> Dicas para melhores fotos
                </CardTitle>
              </CardHeader>
              <CardContent>
                  <ul className="text-sm text-[var(--fg-muted)] space-y-1">
                    <li>• Use boa iluminação natural</li>
                    <li>• Mantenha a mesma distância da câmera</li>
                    <li>• Use roupas justas ou mínimas</li>
                    <li>• Tire fotos no mesmo horário do dia</li>
                    <li>• Mantenha a mesma pose</li>
                    <li>• Tire fotos a cada 2-4 semanas para melhor comparação</li>
                  </ul>
              </CardContent>
            </Card>
            </div>

            {/* Analysis Status */}
            {(isAnalyzing || isComparing) && (
              <Card className={styles.card}>
                <CardContent className="p-4 sm:p-5">
                  <div className="flex items-center space-x-3" role="status" aria-live="polite">
                    <div className="w-6 h-6 border-2 border-[var(--fg-accent)] rounded-full animate-spin border-t-transparent"></div>
                    <div>
                      <p className="font-medium text-[var(--fg-text)]">
                        {isAnalyzing && "IA analisando sua foto..."}
                        {isComparing && "Comparando com fotos anteriores..."}
                      </p>
                      <p className="text-sm text-[var(--fg-muted)]">Isso pode levar alguns segundos</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {currentAnalysis && !isAnalyzing && !isComparing && (
              <Card className={styles.card}>
                <CardHeader
                  className="cursor-pointer hover:bg-[var(--fg-soft)] transition-colors rounded-xl focus-visible:outline-2 focus-visible:outline-[var(--fg-accent)]"
                  role="button"
                  tabIndex={0}
                  aria-expanded={expandedAnalysis === "current"}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault()
                      setExpandedAnalysis(expandedAnalysis === "current" ? null : "current")
                    }
                  }}
                  onClick={() => setExpandedAnalysis(expandedAnalysis === "current" ? null : "current")}
                >
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center space-x-2 text-[var(--fg-text)]">
                      <Sparkles className="h-5 w-5 text-[var(--fg-accent)]" />
                      <span>Resultado da sua Análise</span>
                    </CardTitle>
                    {expandedAnalysis === "current" ? (
                      <ChevronUp className="h-5 w-5 text-[var(--fg-accent)]" />
                    ) : (
                      <ChevronDown className="h-5 w-5 text-[var(--fg-accent)]" />
                    )}
                  </div>
                  <p className="text-sm text-[var(--fg-muted)] mt-1">
                    Clique para {expandedAnalysis === "current" ? "ocultar" : "ver"} a análise completa
                  </p>
                </CardHeader>

                {expandedAnalysis === "current" && (
                  <CardContent className="space-y-6 pt-4">
                    {/* Photo Preview */}
                    <div className="flex items-center gap-4">
                      <div className="w-32 h-40 bg-[var(--fg-soft)] rounded-lg overflow-hidden">
                        <ProtectedProgressPhoto user={user}
                            src={currentAnalysis.photoUrl}
                          alt="Foto analisada"
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div>
                        <Badge className={getPhotoTypeColor(currentAnalysis.photoType)}>
                          {getPhotoTypeLabel(currentAnalysis.photoType)}
                        </Badge>
                        <p className="text-sm text-[var(--fg-muted)] mt-2">
                          {new Date(currentAnalysis.createdAt).toLocaleDateString("pt-BR", {
                            day: "2-digit",
                            month: "long",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                    </div>

                    {/* Analysis Content */}
                    {currentAnalysis.motivacao && (
                      <div className="p-4 bg-[var(--fg-soft)] rounded-lg border border-[var(--fg-border)]">
                        <h4 className="font-semibold text-[var(--fg-text)] mb-2 flex items-center gap-2">
                          <Sparkles className="h-4 w-4" />
                          Motivação
                        </h4>
                        <p className="text-[var(--fg-text)]">{currentAnalysis.motivacao}</p>
                      </div>
                    )}

                    {currentAnalysis.pontosForts && currentAnalysis.pontosForts.length > 0 && (
                      <div className="p-4 bg-[var(--fg-soft)] rounded-lg border border-[var(--fg-border)]">
                        <h4 className="font-semibold text-[var(--fg-text)] mb-2">Pontos fortes</h4>
                        <ul className="space-y-1">
                          {currentAnalysis.pontosForts.map((ponto: string, idx: number) => (
                            <li key={idx} className="text-[var(--fg-text)]">
                              • {ponto}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {currentAnalysis.areasParaMelhorar && currentAnalysis.areasParaMelhorar.length > 0 && (
                      <div className="p-4 bg-[var(--fg-soft)] rounded-lg border border-[var(--fg-border)]">
                        <h4 className="font-semibold text-[var(--fg-text)] mb-2">
                          Áreas para melhorar
                        </h4>
                        <ul className="space-y-1">
                          {currentAnalysis.areasParaMelhorar.map((area: string, idx: number) => (
                            <li key={idx} className="text-[var(--fg-text)]">
                              • {area}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {currentAnalysis.dicasEspecificas && currentAnalysis.dicasEspecificas.length > 0 && (
                      <div className="p-4 bg-[var(--fg-soft)] rounded-lg border border-[var(--fg-border)]">
                        <h4 className="font-semibold text-[var(--fg-text)] mb-2">Dicas específicas</h4>
                        <ul className="space-y-1">
                          {currentAnalysis.dicasEspecificas.map((dica: string, idx: number) => (
                            <li key={idx} className="text-[var(--fg-text)]">
                              • {dica}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {currentAnalysis.focoPrincipal && (
                      <div className="p-4 bg-[var(--fg-soft)] rounded-lg border border-[var(--fg-border)]">
                        <h4 className="font-semibold text-[var(--fg-text)] mb-2">Foco principal</h4>
                        <p className="text-[var(--fg-text)]">{currentAnalysis.focoPrincipal}</p>
                      </div>
                    )}

                    {currentAnalysis.progressoGeral && (
                      <div className="p-4 bg-[var(--fg-soft)] rounded-lg border border-[var(--fg-border)]">
                        <h4 className="font-semibold text-[var(--fg-text)] mb-2">Progresso geral</h4>
                        <p className="text-[var(--fg-text)]">{currentAnalysis.progressoGeral}</p>
                      </div>
                    )}

                    {currentAnalysis.recomendacoesTreino && currentAnalysis.recomendacoesTreino.length > 0 && (
                      <div className="p-4 bg-[var(--fg-soft)] rounded-lg border border-[var(--fg-border)]">
                        <h4 className="font-semibold text-[var(--fg-text)] mb-2">Recomendações de treino</h4>
                        <ul className="space-y-1">
                          {currentAnalysis.recomendacoesTreino.map((rec: string, idx: number) => (
                            <li key={idx} className="text-[var(--fg-text)]">
                              • {rec}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {currentAnalysis.recomendacoesDieta && currentAnalysis.recomendacoesDieta.length > 0 && (
                      <div className="p-4 bg-[var(--fg-soft)] rounded-lg border border-[var(--fg-border)]">
                        <h4 className="font-semibold text-[var(--fg-text)] mb-2">
                          Recomendações de dieta
                        </h4>
                        <ul className="space-y-1">
                          {currentAnalysis.recomendacoesDieta.map((rec: string, idx: number) => (
                            <li key={idx} className="text-[var(--fg-text)]">
                              • {rec}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Optimization Buttons */}
                    {currentAnalysis.otimizacoesSugeridas && (
                      <div className="space-y-4 pt-4 border-t border-[var(--fg-border)]">
                        <h4 className="font-semibold text-[var(--fg-text)] flex items-center gap-2">
                          <Settings className="h-4 w-4" />
                          Otimizações Sugeridas
                        </h4>

                        {currentAnalysis.otimizacoesSugeridas.dieta?.necessaria && (
                          <div className="p-4 bg-[var(--fg-soft)] rounded-xl border border-[var(--fg-border)]">
                            <h5 className="font-medium text-[var(--fg-text)] mb-2">
                              Ajustes na dieta
                            </h5>
                            <p className="text-sm text-[var(--fg-text)] mb-2">
                              {currentAnalysis.otimizacoesSugeridas.dieta.justificativa}
                            </p>
                            <ul className="text-sm text-[var(--fg-muted)] space-y-1 mb-3">
                              {currentAnalysis.otimizacoesSugeridas.dieta.mudancas.map(
                                (mudanca: string, idx: number) => (
                                  <li key={idx}>• {mudanca}</li>
                                ),
                              )}
                            </ul>
                            <p className="text-xs text-[var(--fg-muted)]">
                              Para aderir às sugestões, utilize uma avaliação em lote no histórico.
                            </p>
                          </div>
                        )}

                        {currentAnalysis.otimizacoesSugeridas.treino?.necessaria && (
                          <div className="p-4 bg-[var(--fg-soft)] rounded-xl border border-[var(--fg-border)]">
                            <h5 className="font-medium text-[var(--fg-text)] mb-2">Ajustes no treino</h5>
                            <p className="text-sm text-[var(--fg-text)] mb-2">
                              {currentAnalysis.otimizacoesSugeridas.treino.justificativa}
                            </p>
                            <ul className="text-sm text-[var(--fg-muted)] space-y-1 mb-3">
                              {currentAnalysis.otimizacoesSugeridas.treino.mudancas.map(
                                (mudanca: string, idx: number) => (
                                  <li key={idx}>• {mudanca}</li>
                                ),
                              )}
                            </ul>
                            <p className="text-xs text-[var(--fg-muted)]">
                              Para aderir às sugestões, utilize uma avaliação em lote no histórico.
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                )}
              </Card>
            )}

            {photos.length > 0 && (
              <div>
                <h3 className="text-lg font-semibold text-[var(--fg-text)] mb-4">Últimas Análises</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {photos.slice(0, 3).map((photo) => (
                    <Card key={photo.id} className={styles.card}>
                      <CardContent className="p-4 space-y-3">
                        <div className="aspect-[3/4] bg-[var(--fg-soft)] rounded-xl overflow-hidden border border-[var(--fg-border)]">
                          <ProtectedProgressPhoto user={user}
                            src={photo.photoUrl}
                            alt={`Foto ${getPhotoTypeLabel(photo.photoType)}`}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="flex items-center justify-between">
                          <Badge className={getPhotoTypeColor(photo.photoType)}>
                            {getPhotoTypeLabel(photo.photoType)}
                          </Badge>
                          <p className="text-xs text-[var(--fg-muted)]">
                            {new Date(photo.createdAt).toLocaleDateString("pt-BR")}
                          </p>
                        </div>
                        {photo.analysis && (
                          <p className="text-xs text-[var(--fg-text)] line-clamp-2">
                            {photo.analysis.motivacao}
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
                <button
                  onClick={() => setActiveTab("history")}
                  className={`${styles.secondaryButton} w-full whitespace-normal h-auto mt-4`}
                >
                  Ver Histórico Completo
                </button>
              </div>
            )}
          </TabsContent>

          {/* History Tab */}
          <TabsContent value="history" className="space-y-6 min-w-0">
            {photos.length === 0 ? (
              <Card className={styles.card}>
                <CardContent className="p-8 sm:p-12 text-center">
                  <Camera className="h-12 w-12 text-[var(--fg-muted)] mx-auto mb-4" />
                  <h3 className="text-lg font-semibold text-[var(--fg-text)] mb-2">Nenhuma foto ainda</h3>
                  <p className="text-[var(--fg-muted)] mb-4">
                    Comece enviando sua primeira foto para análise
                  </p>
                  <Button className={styles.primaryButton} onClick={() => setActiveTab("upload")}>
                    <Upload className="h-4 w-4 mr-2" />
                    Enviar Primeira Foto
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                {photos.map((photo) => {
                  const photosList =
                    photo.photos || (photo.photoUrl ? [{ photoUrl: photo.photoUrl, photoType: photo.photoType }] : [])

                  let displayDate = "Data não disponível"
                  try {
                    if (photo.createdAt) {
                      if (typeof photo.createdAt === "string") {
                        displayDate = new Date(photo.createdAt).toLocaleDateString("pt-BR", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                        })
                      } else if (photo.createdAt.toDate) {
                        displayDate = photo.createdAt.toDate().toLocaleDateString("pt-BR", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                        })
                      } else if (photo.createdAt.seconds) {
                        displayDate = new Date(photo.createdAt.seconds * 1000).toLocaleDateString("pt-BR", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                        })
                      }
                    }
                  } catch (error) {
                    console.error("[v0] Error formatting date:", error)
                  }

                  const isExpanded = expandedAnalysis === photo.id

                  return (
                    <Card key={photo.id} className={`${styles.card} overflow-hidden`}>
                      <CardHeader className="py-4 px-3 sm:px-6">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => setExpandedAnalysis(isExpanded ? null : photo.id)}
                            className="min-w-0 flex-1 flex items-center justify-between gap-3 rounded-xl p-2 text-left hover:bg-[var(--fg-soft)] transition-colors"
                          >
                            <span className="flex min-w-0 items-center gap-3">
                              <span className={styles.iconTile}><History size={19} aria-hidden="true" /></span>
                              <span className="font-semibold text-[var(--fg-text)]">Avaliação de {displayDate}</span>
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="h-5 w-5 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-5 w-5 shrink-0 text-[var(--fg-muted)]" aria-hidden="true" />
                            )}
                          </button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Excluir avaliação de ${displayDate}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDeletePhoto(photo.id)
                            }}
                            className="shrink-0 text-[var(--fg-muted)] hover:text-[var(--fg-danger)]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </CardHeader>

                      {isExpanded && (
                        <CardContent className="px-3 sm:px-6 pb-4 sm:pb-6 min-w-0">
                          {photosList.length > 0 && (
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 mb-6">
                              {photosList.map((p: any, idx: number) => (
                                <div
                                  key={idx}
                                  className="relative aspect-[3/4] rounded-xl overflow-hidden bg-[var(--fg-soft)] border border-[var(--fg-border)]"
                                >
                                  <ProtectedProgressPhoto user={user}
                            src={p.photoUrl}
                                    alt={`Foto ${getPhotoTypeLabel(p.photoType)}`}
                                    className="w-full h-full object-contain"
                                  />
                                  <div className="absolute bottom-2 left-2 right-2">
                                    <Badge variant="secondary" className="text-xs bg-[#101721]/90 text-white border-white/10 whitespace-normal text-center">
                                      {getPhotoTypeLabel(p.photoType)}
                                    </Badge>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {photo.analysis ? (
                            <div className="space-y-6 break-words leading-relaxed">
                              {/* Pontos Fortes */}
                              {photo.analysis.pontosFortes && photo.analysis.pontosFortes.length > 0 && (
                                <div className="space-y-3 border-b border-[var(--fg-border)] pb-5">
                                  <h3 className="text-base font-semibold text-[var(--fg-accent)]">Pontos Fortes do Físico</h3>
                                  <ul className="space-y-1">
                                    {photo.analysis.pontosFortes.map((ponto: string, idx: number) => (
                                      <li key={idx} className="flex items-start gap-2 text-sm">
                                        <CheckCircle className="h-4 w-4 text-[var(--fg-accent)] mt-0.5 flex-shrink-0" aria-hidden="true" />
                                        <span>{ponto}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {/* Pontos a Melhorar */}
                              {photo.analysis.pontosAMelhorar && photo.analysis.pontosAMelhorar.length > 0 && (
                                <div className="space-y-3 border-b border-[var(--fg-border)] pb-5">
                                  <h3 className="text-base font-semibold text-[var(--fg-warning)]">Pontos a Melhorar no Físico</h3>
                                  <ul className="space-y-1">
                                    {photo.analysis.pontosAMelhorar.map((ponto: string, idx: number) => (
                                      <li key={idx} className="flex items-start gap-2 text-sm">
                                        <AlertTriangle className="h-4 w-4 text-[var(--fg-warning)] mt-0.5 flex-shrink-0" aria-hidden="true" />
                                        <span>{ponto}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {/* Composição Corporal */}
                              {photo.analysis.composicaoCorporal && (
                                <div className="space-y-3 border-b border-[var(--fg-border)] pb-5">
                                  <h3 className="text-base font-semibold">Composição Corporal</h3>
                                  <div className="bg-[var(--fg-soft)] rounded-xl p-4 space-y-4 text-sm border border-[var(--fg-border)]">
                                    <div className="space-y-2">
                                      <span className="font-medium block">Gordura corporal — estimativa visual da IA</span>
                                      {photo.analysis.composicaoCorporal.faixaGorduraVisual &&
                                        Number.isFinite(photo.analysis.composicaoCorporal.faixaGorduraVisual.min) &&
                                        Number.isFinite(photo.analysis.composicaoCorporal.faixaGorduraVisual.max) ? (
                                        <>
                                          <p className="text-2xl font-semibold tracking-tight tabular-nums text-[var(--fg-accent)]">
                                            {photo.analysis.composicaoCorporal.faixaGorduraVisual.min}–{photo.analysis.composicaoCorporal.faixaGorduraVisual.max}%
                                          </p>
                                          <p className="text-xs text-[var(--fg-muted)]">Hipótese visual aproximada e não validada clinicamente. Não é uma medição nem uma meta; não determina os ajustes de calorias ou macros.</p>
                                        </>
                                      ) : (
                                        <p className="text-sm text-[var(--fg-muted)]">Estimativa indisponível ou fotos insuficientes. A avaliação dos planos continua normalmente.</p>
                                      )}
                                    </div>
                                    <div className="space-y-1 border-t border-[var(--fg-border)] pt-3">
                                      <span className="font-medium block">Gordura corporal — referência registrada:</span>
                                      <span className="font-medium block">
                                        {photo.analysis.composicaoCorporal.percentualGorduraEstimado?.includes("referência do quiz") ||
                                          photo.analysis.composicaoCorporal.percentualGorduraEstimado === "Sem medida registrada"
                                          ? photo.analysis.composicaoCorporal.percentualGorduraEstimado
                                          : "Sem medida registrada nesta avaliação"}
                                      </span>
                                    </div>
                                    {photo.analysis.composicaoCorporal.massaMuscular && (
                                      <div className="space-y-1">
                                        <span className="font-medium block">Desenvolvimento muscular aparente:</span>
                                        <span className="block leading-relaxed">
                                          {photo.analysis.composicaoCorporal.massaMuscular}
                                        </span>
                                      </div>
                                    )}
                                    {photo.analysis.composicaoCorporal.observacoes && (
                                      <p className="text-[var(--fg-muted)] pt-2 border-t border-[var(--fg-border)]">
                                        {photo.analysis.composicaoCorporal.observacoes}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Sobre o Treino */}
                              {photo.analysis.sobreTreino && (
                                <div className="space-y-3 border-b border-[var(--fg-border)] pb-5">
                                  <h3 className="text-base font-semibold">Sobre o Treino</h3>
                                  <p className="text-sm text-[var(--fg-muted)]">
                                    {photo.analysis.sobreTreino}
                                  </p>
                                </div>
                              )}

                              {/* Sobre a Dieta */}
                              {photo.analysis.sobreDieta && (
                                <div className="space-y-3 border-b border-[var(--fg-border)] pb-5">
                                  <h3 className="text-base font-semibold">Sobre a Dieta</h3>
                                  {typeof photo.currentPlansSnapshot?.nutritionalAudit?.comparisonSummary === "string" && (
                                    <p className="text-sm font-medium text-[var(--fg-muted)]">
                                      {photo.currentPlansSnapshot.nutritionalAudit.comparisonSummary}
                                    </p>
                                  )}
                                  <p className="text-sm text-[var(--fg-muted)]">
                                    {photo.analysis.sobreDieta}
                                  </p>
                                </div>
                              )}

                              {/* Evolução Comparada */}
                              {photo.analysis.evolucaoComparada && (
                                <div className="space-y-3 border-b border-[var(--fg-border)] pb-5">
                                  <h3 className="text-base font-semibold text-[var(--fg-accent)]">
                                    Evolução em Comparação à Última Avaliação
                                  </h3>
                                  <div className="bg-[var(--fg-soft)] rounded-xl p-4 space-y-3 border border-[var(--fg-border)]">
                                    <p className="text-sm">
                                      <span className="font-medium">Período:</span>{" "}
                                      {photo.analysis.evolucaoComparada.diasDesdeUltimaAnalise} dias desde a última
                                      análise
                                    </p>
                                    <p className="text-sm font-medium">{photo.analysis.evolucaoComparada.resumo}</p>

                                    {photo.analysis.evolucaoComparada.melhorias &&
                                      photo.analysis.evolucaoComparada.melhorias.length > 0 && (
                                        <div>
                                          <p className="text-sm font-semibold text-[var(--fg-accent)] mb-1">
                                            Melhorias:
                                          </p>
                                          <ul className="space-y-1">
                                            {photo.analysis.evolucaoComparada.melhorias.map(
                                              (m: string, idx: number) => (
                                                <li key={idx} className="text-sm flex items-start gap-2">
                                                  <CheckCircle className="h-4 w-4 text-[var(--fg-accent)] flex-shrink-0" aria-hidden="true" />
                                                  <span>{m}</span>
                                                </li>
                                              ),
                                            )}
                                          </ul>
                                        </div>
                                      )}

                                    {photo.analysis.evolucaoComparada.retrocessos &&
                                      photo.analysis.evolucaoComparada.retrocessos.length > 0 && (
                                        <div>
                                          <p className="text-sm font-semibold text-[var(--fg-danger)] mb-1">
                                            Retrocessos:
                                          </p>
                                          <ul className="space-y-1">
                                            {photo.analysis.evolucaoComparada.retrocessos.map(
                                              (r: string, idx: number) => (
                                                <li key={idx} className="text-sm flex items-start gap-2">
                                                  <AlertTriangle className="h-4 w-4 text-[var(--fg-danger)] flex-shrink-0" aria-hidden="true" />
                                                  <span>{r}</span>
                                                </li>
                                              ),
                                            )}
                                          </ul>
                                        </div>
                                      )}

                                    {photo.analysis.evolucaoComparada.avaliacaoRitmo && (
                                      <p className="text-sm">
                                        <span className="font-medium">Avaliação do Ritmo:</span>{" "}
                                        <span className="capitalize">
                                          {photo.analysis.evolucaoComparada.avaliacaoRitmo}
                                        </span>
                                      </p>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Dicas */}
                              {photo.analysis.dicas && photo.analysis.dicas.length > 0 && (
                                <div className="space-y-3 border-b border-[var(--fg-border)] pb-5">
                                  <h3 className="text-base font-semibold">Dicas</h3>
                                  <ul className="space-y-1">
                                    {photo.analysis.dicas.map((dica: string, idx: number) => (
                                      <li key={idx} className="flex items-start gap-2 text-sm">
                                        <Lightbulb className="h-4 w-4 text-[var(--fg-accent)] mt-0.5 flex-shrink-0" aria-hidden="true" />
                                        <span>{dica}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {photo.nutritionStrategy && (
                                <div className="space-y-4 rounded-2xl border border-[var(--fg-border)] bg-[var(--fg-soft)] p-4 sm:p-5">
                                  <h3 className="text-base font-semibold">Estratégia para o objetivo</h3>
                                  <p className="text-sm font-semibold">{({
                                    recomposicao: "Recomposição corporal",
                                    cutting: "Fase de foco em perda de gordura (cutting)",
                                    bulking: "Fase de foco em ganho de massa (bulking)",
                                    manter: "Manter estratégia atual",
                                    dados_insuficientes: "Mais dados necessários",
                                  } as Record<string, string>)[photo.nutritionStrategy.phase] || "Estratégia em avaliação"}</p>
                                  <p className="text-sm">{photo.nutritionStrategy.rationale}</p>
                                  <p className="text-sm"><strong>Acompanhamento:</strong> {photo.nutritionStrategy.monitoring}</p>
                                  {photo.nutritionStrategy.weightGoalReview?.recommended && (
                                    <div className="space-y-1 text-sm">
                                      <p className="font-semibold">Vale revisar a meta de peso e o prazo</p>
                                      <p>{photo.nutritionStrategy.weightGoalReview.rationale}</p>
                                      <p><strong>Para discutir na revisão:</strong> {photo.nutritionStrategy.weightGoalReview.discussion}</p>
                                      <p className="text-xs text-[var(--fg-muted)]">A meta de peso cadastrada e o plano não serão alterados automaticamente.</p>
                                    </div>
                                  )}
                                  {photo.nutritionStrategy.macroTargets && (
                                    <div className="space-y-1 text-sm">
                                      <p className="font-semibold">Proposta de ajuste de macros, sem alterar as calorias</p>
                                      <p>{photo.nutritionStrategy.macroTargets.calories} kcal • P {photo.nutritionStrategy.macroTargets.protein}g • C {photo.nutritionStrategy.macroTargets.carbs}g • G {photo.nutritionStrategy.macroTargets.fats}g</p>
                                      <p>{photo.nutritionStrategy.macroRationale}</p>
                                      <p className="text-xs text-[var(--fg-muted)]">Confira as novas metas e os alimentos na prévia de adesão à dieta antes de confirmar.</p>
                                    </div>
                                  )}
                                  {photo.phaseNeedsReview && (
                                    <div className="space-y-2">
                                      {photo.nutritionTargetRequest?.phase || localPhaseRequests[photo.id] ? (
                                        <p className="text-sm font-medium text-[var(--fg-accent)]">
                                          {photo.nutritionTargetRequest?.status === "applied" ? "Estratégia aplicada" :
                                            photo.nutritionTargetRequest?.status === "approved" ? "Estratégia revisada. Prepare a prévia da dieta." :
                                              "Estratégia aceita, aguardando revisão das metas."}
                                        </p>
                                      ) : (
                                        <>
                                          <p className="text-xs text-[var(--fg-muted)]">A fase é uma estratégia temporária. O objetivo original e a dieta atual são preservados até a revisão e confirmação das novas metas.</p>
                                          <Button size="sm" variant="outline" className={`${styles.secondaryButton} w-full whitespace-normal h-auto`} disabled={Boolean(optimizationBusy)}
                                            onClick={() => requestNutritionReview(photo.id, true)}>
                                            Aceitar estratégia proposta
                                          </Button>
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Ajustes (só aparece se necessário) */}
                              {photo.analysis.ajustes && photo.analysis.ajustes.necessario && (
                                <div className="space-y-4 rounded-2xl border border-amber-500/25 bg-[var(--fg-surface)] p-4 sm:p-5">
                                  <h3 className="text-base font-semibold text-[var(--fg-warning)]">
                                    Ajustes Recomendados
                                  </h3>

                                  {photo.analysis.ajustes.treino &&
                                    photo.analysis.ajustes.treino.status === "ajuste necessário" &&
                                    photo.analysis.ajustes.treino.sugestoes &&
                                    photo.analysis.ajustes.treino.sugestoes.length > 0 && (
                                      <div className="space-y-3 p-3 sm:p-4 rounded-xl border border-[var(--fg-border)] bg-[var(--fg-soft)]">
                                        <p className="text-base font-semibold">Treino</p>
                                        <ul className="space-y-1">
                                          {photo.analysis.ajustes.treino.sugestoes.map((sug: string, idx: number) => (
                                            <li key={idx} className="text-sm flex items-start gap-2">
                                              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--fg-accent)]" aria-hidden="true" />
                                              <span>{sug}</span>
                                            </li>
                                          ))}
                                        </ul>
                                        {renderFeedbackOptimization(photo, "treino")}
                                      </div>
                                    )}

                                  {photo.analysis.ajustes.dieta &&
                                    photo.analysis.ajustes.dieta.status === "ajuste necessário" && (
                                      <div className="space-y-3 p-3 sm:p-4 rounded-xl border border-[var(--fg-border)] bg-[var(--fg-soft)]">
                                        <p className="text-base font-semibold">Dieta</p>
                                        <ul className="space-y-1">
                                          {(photo.analysis.ajustes.dieta.sugestoes || []).map((sug: string, idx: number) => (
                                            <li key={idx} className="text-sm flex items-start gap-2">
                                              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--fg-accent)]" aria-hidden="true" />
                                              <span>{sug}</span>
                                            </li>
                                          ))}
                                        </ul>
                                        {renderFeedbackOptimization(photo, "dieta")}
                                      </div>
                                    )}
                                </div>
                              )}

                              {/* Conclusão Geral */}
                              {photo.analysis.conclusaoGeral && (
                                <div className="space-y-3 bg-[var(--fg-soft)] rounded-xl p-4 sm:p-5 border border-[var(--fg-border)]">
                                  <h3 className="text-base font-semibold">Conclusão Geral</h3>
                                  <p className="text-sm text-[var(--fg-muted)]">
                                    {photo.analysis.conclusaoGeral}
                                  </p>
                                </div>
                              )}

                              {!photo.analysis.pontosFortes &&
                                !photo.analysis.sobreTreino &&
                                (photo.analysis.desenvolvimentoMuscular ||
                                  photo.analysis.resumoExecutivo ||
                                  photo.analysis.composicaoCorporal) && (
                                  <div className="p-4 bg-[var(--fg-soft)] border border-[var(--fg-border)] rounded-xl text-sm text-center text-[var(--fg-muted)]">
                                    Esta análise usa um formato anterior. As novas análises terão um formato mais
                                    organizado com seções claras.
                                  </div>
                                )}
                            </div>
                          ) : (
                            <div className="p-8 text-center text-[var(--fg-muted)]">
                              <p>Nenhuma análise disponível para esta avaliação.</p>
                            </div>
                          )}
                        </CardContent>
                      )}
                    </Card>
                  )
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
