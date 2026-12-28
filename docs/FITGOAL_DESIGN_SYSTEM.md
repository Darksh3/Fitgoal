# FitGoal — sistema visual premium (fase 1)

A primeira aplicação da identidade é o dashboard. As variáveis de design e os
estilos estão isolados em `app/dashboard/premium-dashboard.module.css`.
O tema existente continua sendo respeitado; nenhuma regra de negócio é alterada.

## Identidade
- Fundo escuro #0B1019, superfícies #171F2D e verde-lima #B5F23D.
- Tipografia clara, métricas em destaque, texto secundário com contraste.
- Cartões sólidos, bordas discretas, espaçamento consistente e cantos suaves.
- Cor reservada para ações, estados e indicadores úteis; evitar brilho excessivo.
- Imagens decorativas subordinadas à legibilidade.

## Interação
- Menu lateral no desktop e navegação modal no mobile.
- Ações de treino, dieta e acompanhamento visíveis e localizáveis.
- Usar somente dados registrados; diferenciar calorias do plano de consumo
  real, frequência definida de treino concluído e ausência de dados de zero.
- Preservar foco visível, labels acessíveis, estados de carregamento,
  assinatura expirada, temas e redução de movimento.

## Próximas fases
Após aprovação do dashboard, reutilizar a mesma identidade nas páginas de treino,
dieta, evolução e análise corporal. Publicar em prévia e validar cada fluxo;
não combinar migração visual com alterações de regras de treino e nutrição.

## Fase 2 — Área autenticada

O tema aprovado foi estendido às páginas treino, dieta, análise corporal,
progresso, dados, assinatura (estrutura externa), complementos, recomendações
e resumo. Tokens semânticos, cabeçalho, botões, cartões, inputs, avisos,
tabelas e responsividade estão em `app/dashboard/premium-pages.module.css`.
O componente de pagamento e seus fluxos internos permanecem intactos.

As rotas, APIs, ações de treino e nutrição, créditos, prévia e confirmação de
feedback e persistência de medidas são preservadas. Em progresso e resumo,
foram eliminadas métricas fixas/sintéticas de apresentação e os caches locais
passam a ser associados ao UID autenticado; não importar dados antigos de dono
desconhecido. Os dados ausentes não são tratados como medições reais.

Validação: regressão automatizada dos fluxos existentes; build de preview e
revisão visual autenticada antes de promover a branch para produção.

## Fase 3 — Aquisição e onboarding premium

Quiz, resultados, teste gratuito, checkout e confirmação de acesso passam a
usar a mesma identidade do dashboard. Os dados do quiz e as respostas que
alimentam geração de treino/dieta, avaliação e feedback são preservados,
inclusive os desenhos de referência de gordura corporal. As telas agrupadas
mantêm os IDs canônicos das perguntas para permitir uma migração sem alterar o
contrato da geração dos planos. A prévia deve ser aprovada antes da main.
