# FitGoal — jornada de checkout, cadastro e ativação (prévia)

## Alterações

- Tema escuro unificado com superfícies sólidas e ações verde-lima; layout responsivo em duas colunas no desktop e uma coluna no celular; navegação e foco de teclado; suporte a movimento reduzido.
- Checkout: resumo de valores reais calculados pela mesma regra existente (sem promessa de desconto da roda ou garantia incondicional), link da política de reembolso, métodos de pagamento selecionáveis por teclado, dados com labels, complementos opcionais claramente identificados, valores agregados em tempo real. No fluxo cartão, quem paga revisa o pedido antes que o Stripe crie a intenção de pagamento; o valor/complementos ficam congelados enquanto o formulário é exibido. CPF/telefone permanecem obrigatórios no fluxo Pix/boleto; não são enviados pelo endpoint do cartão, que usa nome/e-mail.
- Mantidos os endpoints e handlers de pagamento, listener Pix, criação e exibição do boleto, confirmação do Stripe, seleção de complementos e roteamento do trial. O Pix gerado/boleto gerado não promete conta liberada nem oferece uma segunda cobrança. O checkout não preenche ou atribui dados de um rascunho de quiz local que pertence a outro UID.
- Trial: formulário com os mesmos campos e vínculo de credenciais, instruções de confirmação de e-mail, reenvio, ativação com token e estado de planos disponíveis/pendentes. Nenhum prazo novo e nenhuma geração de plano nova foram adicionados. 
- Pós-checkout: não anuncia sucesso por HTTP com erro, parâmetro ausente ou retorno de Stripe não confirmado. O retorno Stripe apenas lê o documento de pagamento do usuário autorizado via Firebase (o webhook existente é que inicia a liberação de conta). Não dispara compra com preço inventado. A confirmação do pagamento é distinta da disponibilidade dos planos. 
- Cinco testes automatizados UI/contrato: estado Stripe por dono/gateway/status, retorno pós-checkout explícito, valor de compra confirmado, preservação das chamadas originais, ausência de novos caminhos mutáveis no retorno do cartão.

## Limitações e pontos a revisar antes de produção

Não foram feitos pagamentos reais, testes de cartão, emissão de boleto ou cadastro real. A execução local usa Node para testar os contratos e funções puras; build e verificação visual da prévia devem seguir antes da publicação.

A revisão encontrou riscos preexistentes na camada de pagamentos, fora do escopo de redesign e sem alterações novas às rotas do servidor:

1. `app/api/handle-post-checkout/route.tsx` (aprox. linhas 45–136): aceita identificadores/payloads enviados pelo cliente e pode prosseguir para liberação de conta sem verificação explícita de propriedade e de status confirmado no caminho de pagamento. O backend precisa autenticação/autorização, consulta independente ao gateway, validação de valor/produtos/duração e idempotência por transação.
2. `app/api/handle-post-checkout/route.tsx` (aprox. linhas 136–153): o caminho `payment_intent_id` espera um objeto Stripe Customer não nulo e metadata de outro formato. Já `app/api/create-stripe-payment-intent/route.ts` (aprox. linhas 25–43) cria PaymentIntent sem relacionar Stripe Customer e salva nome/e-mail/planType na metadata. O retorno de cartão desta prévia não passou a chamar esse caminho inseguro; observa `/payments/{paymentId}` no Firestore, atualizado pelo webhook existente. O acesso pode permanecer pendente mesmo com pagamento confirmado.
3. Os endpoints de criação de pagamentos usam valor fornecido pelo frontend (Asaas aprox. linhas 52–65, Stripe aprox. linhas 25–28). A origem de preço precisa ser uma tabela autorizada no servidor. A prévia não mudou os preços/totais enviados anteriormente; congelar o valor revisado no formulário é uma proteção visual e não substitui validação no backend.
4. A API de pós-checkout retorna `received: true`, mas não informa se o e-mail foi enviado ou se treino/dieta estão prontos (aprox. linhas 826–832); portanto a interface não promete esses estados. O evento Purchase CAPI existente usa um preço legado (aprox. linhas 527–550), que precisa ser reconciliado com o valor real do provedor e deduplicado por identificador de transação. Removemos o fallback inventado no navegador.
5. O backend dos webhooks também precisa revisão de plano/duração, conciliação e complementos antes de publicar a jornada paga. As regras de renovação/cancelamento exibidas devem refletir as condições reais dos gateways e a política publicada.

Recomendação: liberar o redesign na prévia, fazer QA com credenciais e gateways de teste, corrigir a integração de compra/ativação e validar métricas antes de levar o checkout a produção.
