# FitGoal — revisão técnica (primeira entrega)

**Estado: candidato de homologação. Não fazer merge antes da validação indicada abaixo.** A branch nasce da main no commit `fe65da13096394d7f7f47a33d379037c956d9a10`.

## Escopo

- Identidade autenticada nas rotas de geração, mudança de objetivo, trial e limpeza; sem credenciais compartilhadas no trial self-service e administrativo.
- Trial autoativado: manter o UID do quiz, vincular uma senha individual via Firebase Auth, confirmar o endereço de email, ativar por sete dias sem aumentar o prazo ao repetir uma solicitação. A ativação e o estado de geração dos planos são distintos.
- Registro de elegibilidade do trial em coleção server-only `trialClaims` (hash do email normalizado, data da ativação; sem armazenar o email nessa coleção). Revisar política de retenção antes da publicação. Regras Firestore propostas não foram implantadas.
- Preservação de planos validados quando a IA falha; escopos de geração diet/workout/both, com both como padrão. Metas e totais não são preenchidos artificialmente.
- Preferências do quiz e horários das refeições por nome; preservação das determinações de frequência, tolerâncias e suplementos. A IA continua selecionando os alimentos.
- Validação de integridade com números, quantidades e consistência energética aproximada; não equivale a confirmação científica da composição de cada alimento.
- Compatibilidade de campos legados, correções no cálculo e apresentação de totais; dados existentes somente serão modificados mediante operações explícitas do usuário. Substituição e adição de alimentos não retornam placeholders nutricionais nem alteram os macros artificialmente. São sugestões manuais, sem garantia de equivalência com o crédito de macros nem verificação de alérgenos em fonte externa.
- O catálogo alimentar existente mantém-se intacto nesta entrega. A ampliação das referências, o teste real de capacidade da IA, a unificação dos casos divergentes das fórmulas e a revisão de otimização são etapas seguintes.

## Testes locais

Com Node 22.18+ (recomendado Node 24), execute `npm run test:fitgoal`. Na suíte final, 94 testes passaram (incluindo validação, geração, escopos, autenticação, trial, interface e ajustes de alimentos com mocks). Os cenários são sintéticos; nenhuma chamada à OpenAI, Firebase, serviços de pagamento ou outros sistemas de produção é necessária.

## Critérios antes do merge

1. Implemente um projeto Firebase de homologação isolado e configure as variáveis de Preview do Vercel para esse projeto. Não aponte Preview para o banco, gateways, webhooks ou email de produção.
2. Valide build Next.js, faça verificação TypeScript explícita (a configuração preexistente ignora erros), rode testes e confirme regras Firestore no emulador, inclusive acesso entre UIDs.
3. Novo quiz: conta anônima própria, vínculo de email, confirmação e ativação de trial. Verifique reenvio, cancelamento, repetição/conflito, prazo do servidor e preservação dos planos.
4. Conta antiga: dados legados, sem suplementos, whey e hipercalórico; gerar somente dieta/treino; falha parcial e duas tentativas; ausência de sobrescrita artificial dos macros; edição manual com espelhos sincronizados e flags invalidadas.
5. Simule falha da IA e alteração concorrente do quiz/plano. Verifique `plansStatus` e estado no dashboard.
6. As configurações de duração/quantidade de exercícios e quantidade de refeições do gerador principal devem permanecer as determinadas pelo FitGoal.
7. Revise o fluxo de pós-checkout Stripe/Asaas; a rota legada de pós-checkout possui outros problemas de autorização e confirmação de pagamento que não são resolvidos pela autenticação da geração. Não execute pagamentos reais em Preview.
8. Revise a política de privacidade, as APIs de análise por foto e o armazenamento de imagens. Restringir a leitura da coleção não torna URLs já públicas privadas.
9. Contas antigas que usaram senha compartilhada precisam de recuperação/rotação segura de credenciais; retirar a senha do código não revoga senhas já atribuídas historicamente.
10. Faça revisão humana das metas e fórmulas nutricionais e da cobertura alimentar. Validação aritmética não é avaliação clínica, e as metas não devem ser modificadas com base apenas na foto ou no biotipo.

## Decisões pendentes

- Os caminhos com/sem calorieGoal têm regras diferentes de proteína. Não unificar sem decidir qual regra de negócios prevalece.
- O endpoint update-goal-plan utiliza uma regra preexistente de 5–6 refeições; a otimização usa outra contagem por objetivo. Definir como validar versões já registradas antes de habilitar a otimização após mudanças de objetivo.
- A variável opcional `FITGOAL_DIET_MODEL` permite testar outro modelo apenas na dieta; sem variável, os defaults anteriores continuam (gpt-4o-mini na geração principal e gpt-4o na mudança de objetivo). O treino permanece com o modelo original. Não aumentar custo ou liberar para produção sem validação.
