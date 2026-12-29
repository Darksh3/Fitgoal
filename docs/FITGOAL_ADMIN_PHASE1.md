# FitGoal — etapa 1, segurança e dados administrativos

## Escopo
- Sessão de admin verificada no servidor (JWT HS256, emissor/audiência/versão, validade de 8 horas, cookie HttpOnly/Secure/SameSite), verificação adicional na camada de proxy e nas APIs, origem das mutações verificada, logout no servidor; login com limite persistente por IP (10 tentativas/15 min). Cookies legados deixam de funcionar. Não substitui MFA nem revogação de um JWT copiado antes do vencimento.
- APIs administrativas de analytics, filtros e feedback passam a exigir sessão; acesso à área de feedback usa a mesma sessão. Diagnóstico que alterava pagamentos desativado; migração de peso protegida. Não executamos migrações de clientes.
- Indicadores de leads, contas, planos pagos e trials a partir de suas coleções reais; pagamentos Stripe/Asaas normalizados (datas ISO/Timestamp, status, valores BRL). Ausência de dados, amostras incompletas e registros de teste não são representados como receita. A API de consolidação recusa acima de 2.000 registros por coleção; antes de atingir esse volume, implementar contadores/agregações incrementais.
- Lista e detalhe de usuários consultam a coleção users; expiração atualizada nos dois campos existentes, sem conceder novo tipo de plano. Funil de leads é uma reconstrução por coorte, não substitui eventos reais do quiz.
- Fotos novas são protegidas sem alterar o modelo de IA: AES-256-GCM com chave dedicada, metadados restritos ao servidor, armazenamento Blob existente contém somente ciphertext, autorização Firebase vinculada ao titular, entrega e exclusão via endpoint autenticado, entradas de análise sem URLs externas. Histórico de fotos públicas permanece visível ao titular, mas comparação de novas análises usa somente fotos já protegidas de ângulo compatível. A referência privada precisa ser acessada na UI autenticada; não compartilhar a URL de armazenamento.
- Sem mudanças no quiz, identidade visual do cliente, fórmulas de dieta ou tabela de exercícios. A identidade administrativa recebe primeiro polimento próprio.

## Configuração e continuidade (segredos nunca no Git)
- ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_JWT_SECRET, FIREBASE_SERVICE_ACCOUNT_KEY já são parte do projeto. Confirmar disponibilidade na prévia. A senha e a chave antigas devem ser rotacionadas com o proprietário em segurança, se necessário.
- PROGRESS_PHOTO_KEY é uma nova chave base64 de 32 bytes, exclusivamente server-side; precisa existir no ambiente de deploy antes de permitir novos uploads. Guarde backup seguro e planeje rotação/versionamento: perder a chave torna as fotos protegidas ilegíveis. Não trocar a chave existente arbitrariamente. Prévia deve usar dados fictícios, idealmente um projeto Firebase isolado.
- Regras de Firestore existentes negam por padrão coleções novas; verificar as regras efetivamente publicadas no Firebase. A coleção progressPhotoUploads nunca deve ser legível/escrevível pelo SDK cliente. Rate limit: configurar expiração/limpeza operacional dos registros antigos de adminLoginRateLimits antes de escala.
- Migração de fotos legadas: inventariar sem expor dados; mapear propriedade; copiar/encriptar para armazenamento protegido, atualizar referências e testar o histórico antes de excluir o objeto público. Não excluir ou migrar automaticamente sem confirmação. Definir limpeza de uploads abandonados e retenção.
- Testes locais: fixtures sintéticas; não usar fotos reais, contas reais, cobrança ou alterações de assinatura em produção.

## Bloqueadores para lançamento comercial
- A revisão anterior constatou que checkout/pós-checkout e webhooks têm caminhos legados que ainda precisam de validação independente do status/valor/produtos no gateway, comprovação de titularidade e idempotência da liberação. Os preços comerciais devem ser definidos no servidor; não confiar no total informado pelo navegador. O webhook Asaas necessita autenticação/verificação. O webhook Stripe passa a registrar os valores confirmados pelo provedor, mas isso não resolve sozinho a liberação de acesso.
- Fazer teste end-to-end em ambiente de teste do gateway: PIX/cartão/boleto, confirmação, repetição de webhook, falha/reembolso, trial/expiração, atribuição e email. Não realizar cobranças reais sem autorização. Não declarar o sistema comercial pronto até esses itens passarem.
- Verificar login/logout autênticos e leitura de admin com proprietário. Depois de avaliar em preview + testes, decidir a publicação e prosseguir com o redesign premium completo.

## Revisão independente (29/12/2026)
- Checkout: vincular pedidos imutáveis a identidade autenticada; confirmar preço, moeda, produto, duração e estado diretamente com o gateway. Validar origem do webhook Asaas e rejeitar pagamentos pendentes/falsos; recibo único por transação e processamento durável/idempotente. Não usar a página de sucesso como fonte de autorização. Restringir consultas de status ao dono; revisar cancelamento/reembolso e endpoints históricos.
- Antes de produção: validar regras publicadas, executar teste de dois titulares fictícios de fotos e fluxo de pagamentos no sandbox. Não liberar tráfego pago confiando nos registros atuais do checkout. Sem teste real de pagamentos nesta etapa.
- UI: primeira evolução do shell e visão geral, sem copiar a referência. Os indicadores financeiros são registros internos, não conciliação de caixa.

- Trial: validação de vínculo entre email e UID, duração entre 1 e 90 dias, extensão a partir do maior entre agora e vencimento, sem sobrescrever plano pago. Revalidação transacional. Casos com referências incompatíveis exigem revisão; geração sem quiz completo fica pendente.
- Exportações CSV com as células escapadas e proteção contra interpretação como fórmulas.
- Análise corporal: não registrar conteúdo bruto das respostas da IA e não inventar evolução quando houver resposta inválida.
