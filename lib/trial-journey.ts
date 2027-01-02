// Decide only the onboarding destination. Never infer an entitlement from
// a generated plan or activate a trial merely because a user has signed in.
// Unknown/legacy entitlement records remain on the existing account path.
const record = (value: unknown): Record<string, any> | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : null
const key = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') : ''
const placeholders = new Set(['', '-', 'none', 'sem plano', 'free', 'gratis', 'gratuito', 'inactive', 'inativo'])

export function hasRegisteredAccessHistory(data: Record<string, any>) {
  if (data.hasPaid === true || data.isPremium === true || data.blocked === true || data.isBlocked === true || data.hasTrialActivated === true) return true
  if (['subscriptionExpiresAt','expirationDate','planExpiresAt','trialExpiresAt','trialActivatedAt','paidAt','subscriptionId','stripeCustomerId','asaasPaymentId','lastPaymentId'].some(field=>data[field] != null && data[field] !== '')) return true
  if ([data.plan,data.planType,data.planName,data.subscription].some(value=>typeof value==='object'&&value!==null || !placeholders.has(key(value)))) return true
  return !placeholders.has(key(data.subscriptionStatus)) && !['pending','pendente'].includes(key(data.subscriptionStatus))
}

export function hasSavedQuiz(data: Record<string, any>) {
  const quiz=record(data.quizData) ?? record(data.quizAnswers) ?? data
  const gender=quiz.gender, goal=quiz.goal ?? quiz.goals
  return typeof gender==='string' && !!gender.trim() && (Array.isArray(goal)?goal.some(v=>typeof v==='string'&&!!v.trim()):typeof goal==='string'&&!!goal.trim())
}

export function pendingActivationDestination(data: Record<string, any> | null | undefined, continueTrial=false): '/trial' | '/quiz/results' | '/quiz' | null {
  if (data && hasRegisteredAccessHistory(data)) return null
  if (!data || !hasSavedQuiz(data)) return '/quiz'
  return continueTrial ? '/trial' : '/quiz/results'
}
