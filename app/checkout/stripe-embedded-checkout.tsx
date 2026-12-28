"use client"

/**
 * StripeEmbeddedCheckout
 *
 * Componente de checkout embutido para pagamento com cartão via Stripe.
 * Uso: importe este componente na sua checkout page e renderize quando
 *      paymentMethod === "credit_card"
 *
 * Fluxo:
 * 1. Usuário preenche apenas email e nome (sem CPF, CEP, endereço)
 * 2. Ao confirmar, chama /api/create-stripe-payment-intent
 * 3. Exibe o StripeCardForm com os campos do cartão via Stripe Elements
 * 4. Ao confirmar o pagamento, redireciona para /success
 *
 * Integração no checkout/page.tsx:
 * ─────────────────────────────────
 * import { StripeEmbeddedCheckout } from "./stripe-embedded-checkout"
 *
 * // No lugar do formulário de cartão antigo (Asaas):
 * {paymentMethod === "credit_card" && (
 *   <StripeEmbeddedCheckout
 *     amount={totalAmount}
 *     planType={selectedPlan}
 *     clientUid={clientUid}
 *     customerEmail={formData.email}
 *     customerName={formData.name}
 *     orderBumps={orderBumps}
 *     onSuccess={(paymentIntentId) => router.push(`/success?payment_intent=${paymentIntentId}`)}
 *   />
 * )}
 */

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { StripeCardForm } from "@/components/stripe-card-form"
import { Button } from "@/components/ui/button"
import { Loader2, CreditCard } from "lucide-react"

interface StripeEmbeddedCheckoutProps {
  amount: number
  planType: string
  clientUid: string
  customerEmail: string
  customerName: string
  orderBumps?: { ebook?: boolean; protocolo?: boolean }
  onSuccess?: (paymentIntentId: string) => void
  description?: string
  onProcessingChange?: (processing: boolean) => void
}

export function StripeEmbeddedCheckout({
  amount,
  planType,
  clientUid,
  customerEmail,
  customerName,
  orderBumps,
  onSuccess,
  description,
  onProcessingChange,
}: StripeEmbeddedCheckoutProps) {
  const router = useRouter()
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [paymentIntentId, setPaymentIntentId] = useState<string | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [didInitialize, setDidInitialize] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [paymentSuccess, setPaymentSuccess] = useState(false)

  // Passo 1: Criar o PaymentIntent e obter o clientSecret
  async function initializePayment() {
    setDidInitialize(true)
    setIsCreating(true)
    onProcessingChange?.(true)
    setError(null)

    try {
      const res = await fetch("/api/create-stripe-payment-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount,
          planType,
          clientUid,
          customerEmail,
          customerName,
          orderBumps: orderBumps || {},
          description: description || `Plano ${planType} - Fitgoal`,
        }),
      })

      const data = await res.json()

      if (!res.ok || data.error) {
        setError(data.error || "Erro ao inicializar pagamento")
        return
      }

      setClientSecret(data.clientSecret)
      setPaymentIntentId(data.paymentIntentId)
    } catch (err: any) {
      setError("Erro de conexão. Tente novamente.")
    } finally {
      setIsCreating(false)
      onProcessingChange?.(false)
    }
  }

  // Passo 2: Pagamento confirmado pelo Stripe
  function handlePaymentSuccess(intentId: string) {
    setPaymentSuccess(true)
    onProcessingChange?.(true)
    if (onSuccess) {
      onSuccess(intentId)
    } else {
      router.push(`/success?payment_intent=${intentId}&gateway=stripe`)
    }
  }

  function handlePaymentError(msg: string) {
    setError(msg)
  }

  useEffect(() => {
    if (!didInitialize) {
      initializePayment()
    }
  }, [didInitialize])

  // Estado: pagamento bem-sucedido
  if (paymentSuccess) {
    return (
      <div className="text-center py-8">
        <div className="w-16 h-16 bg-[#B5F23D] rounded-full flex items-center justify-center mx-auto mb-4">
          <svg className="w-8 h-8 text-black" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h3 className="text-xl font-bold text-white mb-2">Pagamento confirmado</h3>
        <p className="text-gray-400">Aguarde a verificação do acesso.</p>
      </div>
    )
  }

  // Estado: formulário do cartão pronto
  if (clientSecret && paymentIntentId) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 mb-4">
          <CreditCard className="w-5 h-5 text-lime-400" />
          <span className="text-white font-medium">Dados do Cartão</span>
        </div>

        {error && (
          <div role="alert" className="bg-red-900/20 border border-red-800 text-red-300 rounded-lg p-3 text-sm">
            {error}
          </div>
        )}

        <StripeCardForm
          clientSecret={clientSecret}
          paymentIntentId={paymentIntentId}
          amount={amount}
          onSuccess={handlePaymentSuccess}
          onError={handlePaymentError}
          onProcessingChange={onProcessingChange}
        />
      </div>
    )
  }

  // Estado inicial: carregando o formulário
  return (
    <div className="space-y-4">
      <div className="bg-[#101722] border border-[#2C3748] rounded-xl p-4">
        <div className="flex items-center gap-3 mb-3">
          <CreditCard className="w-5 h-5 text-lime-400" />
          <span className="text-white font-medium">Cartão de Crédito</span>
        </div>
        <p className="text-gray-400 text-sm">
          Preparando pagamento seguro via Stripe. Aguarde enquanto o formulário é carregado.
        </p>
      </div>

      {error && (
        <div className="space-y-3">
          <div role="alert" className="bg-red-900/20 border border-red-800 text-red-300 rounded-lg p-3 text-sm">
            {error}
          </div>
          <Button
            onClick={initializePayment}
            disabled={isCreating}
            className="w-full bg-[#B5F23D] hover:bg-[#C5F668] text-black font-bold py-4 text-lg rounded-xl"
          >
            {isCreating ? (
              <>
                <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                Tentando novamente...
              </>
            ) : (
              "Tentar novamente"
            )}
          </Button>
        </div>
      )}

      {!error && (
        <div className="w-full bg-[#101722] border border-[#2C3748] rounded-xl p-6 text-center text-sm text-slate-400">
          {isCreating ? (
            <div className="flex items-center justify-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin" />
              Inicializando pagamento...
            </div>
          ) : (
            "Carregando campo de cartão..."
          )}
        </div>
      )}
    </div>
  )
}

