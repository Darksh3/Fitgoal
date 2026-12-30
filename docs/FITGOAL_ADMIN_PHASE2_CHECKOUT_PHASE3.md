# FitGoal – homologação Admin / Checkout

Este trabalho é entregue em branch de preview. Não publicar na main antes da homologação.

## Gateway
- Asaas é o provedor padrão para Pix, boleto e cartão. Cartão abre invoiceUrl HTTPS hospedada pelo Asaas; nenhum campo PAN/CVV entra no FitGoal.
- Preview requer ASAAS_ENVIRONMENT=sandbox, ASAAS_API_KEY da conta Sandbox e ASAAS_WEBHOOK_TOKEN do endpoint sandbox. Não usar dados pessoais/cartões reais.
- Webhook: /api/webhooks/asaas. Registrar eventos de confirmação, recebimento, falha, vencimento, reembolso e chargeback no provedor. Validar que o endpoint sandbox está acessível ao Asaas (proteção do preview pode impedir callback).
- Stripe permanece em standby. Só reativar conscientemente com CHECKOUT_STRIPE_ENABLED=true e NEXT_PUBLIC_CHECKOUT_STRIPE_ENABLED=true, chaves públicas/secretas do mesmo modo e STRIPE_WEBHOOK_SECRET correspondente. Não configurar agora.
- Cobranças reais requerem VERCEL_ENV=production e CHECKOUT_LIVE_ENABLED=true. Não definir esse opt-in antes da aprovação. Asaas de produção exige ASAAS_ENVIRONMENT=production e token de webhook correspondente.
- Produtos: 30/90/180 dias de acesso, pagamento único (não há renovação automática). Complementos comprados são liberados para a mesma conta.
- Falhas incertas e pedidos pendentes não geram outra cobrança por timeout. Cancelamento autônomo e retomada entre dispositivos requerem homologação adicional.
- Reembolso/chargeback: conciliação sinaliza revisão operacional, sem apagar direitos de outras compras. Não automatizar estorno sem processo validado.
- Pagamentos de teste registram simulação, nunca ativam assinatura, marca lead como cliente ou geram venda real.

## Dados e administração
- Manter a proteção de uploads novos de fotos; registros de teste antigos não são migrados, apagados ou tornados privados retroativamente.
- Rules em firestore.rules precisam ser testadas em emulador e publicadas no projeto correto antes do lançamento. Não alterar regras da base de produção durante preview.
- PDFs de complementos movidos para diretório privado do build; download exige token do titular e direito adquirido. Histórico Git/deploys antigos pode conter arquivos anteriormente públicos.
- Editor de quiz apenas consulta o fluxo vigente; editor de versões não é conectado ao quiz ativo. Prompt Studio é registro de prompts, não substitui automaticamente os prompts do gerador. Rascunhos editáveis; publicação do registro não significa implantação na IA.
- Pagamentos confirmados antigos sem a nova associação checkoutOrders não liberam direitos pelo novo webhook. Conferir a base existente antes de ativar.
- PostPurchaseJobs registra pendências para geração/aviso/conversão. O worker de e-mail/conversão não faz parte desta etapa; dashboard pode preparar planos conforme fluxo existente.
- Cards de receita não devem contabilizar teste nem evento de intenção de compra como venda.

## Testes manuais antes de produção
1. Conta de teste com e-mail confirmado e quiz completo, verificar preservação do UID; testar acesso de outra conta negado.
2. Sandbox Asaas: Pix, boleto e link cartão. Confirmar cada um no sandbox; conferir status e nenhum direito comercial concedido.
3. Repetir requisição e webhook, simular expiração e recarga, resposta perdida, rejeição de valor/método/UID; verificar que não duplica cobranças ou prazo.
4. Abrir Admin autenticado em desktop e celular, testar filtros, exportações, detalhes, trial sem cobrança e logout; verificar todas as rotas de admin/API sem sessão.
5. Executar testes Firestore emulator e validar geração de planos/entregas no ambiente apropriado. Só então aprovar publicação e configuração real.
