# Asaas — recorrência por cartão

A funcionalidade usa a página hospedada do Asaas (POST /v3/checkouts,
chargeTypes RECURRENT). Nenhum PAN, validade ou CVV chega ao FitGoal.
Os valores de contratação são imutáveis: R$29,90/mês, R$79,90/trimestre,
R$149,90/semestre. Períodos recorrentes seguem meses de calendário;
pagamento único permanece 30/90/180 dias. PIX e boleto continuam avulsos.
Complementos são compras avulsas separadas; trial continua sem cartão.
A seleção de modalidade recorrente pode ser padrão, mas a autorização
expressa não vem marcada. Não alterar nem migrar contratos existentes.

## Proteção e ativação

- A criação requer ASAAS_RECURRING_ENABLED=true, credenciais Asaas válidas,
  ASAAS_WEBHOOK_TOKEN, RESEND_API_KEY e CRON_SECRET. Live exige também
  CHECKOUT_LIVE_ENABLED=true e VERCEL_ENV=production. Não ativar live antes
  de validar sandbox. Desligar a flag bloqueia novas assinaturas, não o
  webhook nem cancelamentos das existentes.
- Configurar no sandbox um webhook dedicado em /api/webhooks/asaas com
  token correto; se a proteção Vercel bloquear o webhook, configurar
  uma URL de teste autorizada/protegida. Nunca misturar chave/secret da
  produção com sandbox. Usar conta de teste, não clientes reais.
- Manter eventos PAYMENT_CREATED/CONFIRMED/RECEIVED/OVERDUE/DELETED,
  PAYMENT_CREDIT_CARD_CAPTURE_REFUSED (se disponível), eventos de estorno e
  chargeback já configurados; adicionar CHECKOUT_CREATED/PAID/CANCELED/EXPIRED,
  SUBSCRIPTION_CREATED/UPDATED/DELETED. Conferir opções disponíveis no painel.
- Testar: autorização desmarcada, 3 ciclos, pagamento de cartão de teste,
  cancelamento pelo painel, checkout expirado, webhook duplicado, estorno,
  atraso, renovação do acesso, ausência de grant comercial no sandbox,
  lembrete e cancelamento antecipado.
- Só após homologação: confirmar permissões da chave no ambiente real,
  adicionar os eventos ao webhook real sem excluir os eventos existentes,
  confirmar a configuração do remetente Resend, então ativar a flag.
- Cron Vercel diário às 09h de São Paulo (12h UTC); verifica cobranças
  pendentes em D-7 e D-1 e usa um registro/idempotency key por envio.
  A entrega de e-mail não é garantida; status de tentativa fica no Firestore.
  Em caso de erro ou resposta incerta, revisar sem duplicar mensagens.
  Para grande escala, migrar para processamento paginado/filas.

## Operação

Os contratos e mapeamentos ficam em coleções privadas e são modificados via
Firebase Admin. O cliente só consulta/cancela seu contrato via API autenticada.
A trava compartilhada com o checkout avulso impede pedidos concorrentes;
não liberar uma trava de timeout sem conciliar com Asaas. Uma remoção
confirmada encerra cobranças pendentes/futuras, mas não retira período
já quitado. Estornos/chargebacks entram em conferência. O admin exibe MRR
estimada (não dinheiro recebido), cancelamentos e cobranças previstas.
O registro de confirmação de cada cobrança e o acesso são transacionais,
com recibo por ID da cobrança e por data do ciclo. Os eventos de assinatura
e callbacks não bastam para conceder acesso. A exclusão de conta requer
cancelamento confirmado da recorrência existente.
