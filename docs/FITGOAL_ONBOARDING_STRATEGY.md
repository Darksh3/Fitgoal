# FitGoal — estratégia de onboarding e conversão

## Decisão de produto

O quiz tem 29 perguntas numeradas e uma etapa final. Reduzir a quantidade de
telas sem apagar dados necessários ou mudar regras de treino, dieta, preço,
assinatura e teste gratuito. Manter as ilustrações de gordura corporal existentes
e identificá-las como uma referência visual, não como medição.

O número máximo planejado de telas passa de 30 para 24 (23 quando o detalhamento
de restrições não é necessário), incluindo a conclusão; a versão anterior também
tinha intersticiais adicionais. As informações permanecem compatíveis com o
modelo atual.

## Auditoria de campos

| IDs anteriores | Dados | Uso | Decisão |
| --- | --- | --- | --- |
| 1–4 | sexo informado, biotipo, objetivos, tendência de mudança de peso | perfil, cálculo e geração, análise posterior | manter; tratar biotipo como autorrelato; revisar seu peso no cálculo em auditoria científica separada |
| 5 | referência visual de gordura | análise e contexto de recomposição, não medição | manter as imagens originais |
| 6–7 | áreas de foco, padrão alimentar | treino e restrições da dieta | manter |
| 8–10 | doces, álcool, hidratação | contexto de geração alimentar e feedback | manter; avaliar eventual agrupamento com métricas |
| 11–14 | idade, altura, peso, objetivo de peso | cálculo e personalização | agrupar em uma tela |
| 15 | nível de treino | seleção de volume e exercícios | manter |
| 16–18 | preferência de cardio, flexões, alongamento | análise/feedback e otimização posterior | agrupar em uma tela; corrigir persistência |
| 19–20 | dificuldades anteriores, objetivos adicionais | adesão relatada, feedback e contexto | manter na prévia, candidatas a revisão baseada em abandono e uso real |
| 21–23 | equipamentos, tempo, dias | condicionam a ficha de treino | manter |
| 24 | preferências de alimentos e autonomia de escolha | construção e otimização de refeições | manter |
| 25–26 | alergias/restrições e detalhes | segurança, validação e personalização | manter ramificação obrigatória quando aplicável |
| 27 | aceita suplemento | contrato de cálculo alimentar | manter |
| 28–29 | nome/e-mail | identificação de lead, recuperação da jornada | agrupar |
| 30 | confirmação real de envio | persistência e resultados | remover porcentagem fictícia; feedback de estado real |

Não inferir melhora de conversão somente a partir de estética ou de
redução de telas. Evitar alegações de resultados garantidos, prazos artificiais,
descontos não aplicados e prova social não verificada.

## Mensuração

A versão premium separa métricas de prévia e produção e registra as telas realmente visitadas e uma conclusão explícita
depois do envio confirmado. O painel separa o histórico anterior (que marcava
conclusão ao entrar na última tela) da nova versão, trata ramificações e telas
agrupadas sem contabilizá-las como abandonos, e distingue sessões em andamento
de saídas sem atividade há mais de 30 minutos. O perfil agregado só armazena
categorias autorizadas por uma lista fechada, nunca texto livre, nome, e-mail,
pesos, alergias ou outras informações de saúde no evento de funil. Relatórios
de respostas legados ficam indisponíveis devido à associação histórica incorreta
entre campos e IDs; não se apagam os registros anteriores.

Antes de promover, validar em mobile e desktop, volta e edição dos campos
agrupados, alergias sim/não, aceitação de suplemento, ambos os sexos, seleção
de objetivos, resultados, valores reais do checkout, validações, erro de rede,
ativação e pendência de plano. Não efetuar pagamentos reais em testes.

Para medir resultado após aprovação: observar taxa início→conclusão de quiz,
resultado→início de teste, teste→conta liberada, conta→primeira sessão e
conversão para assinatura. Acompanhar retenção, reembolso, erros de geração,
custo por plano/cliente ativo e margem de contribuição. Comparar coortes de
origem de tráfego e dispositivos equivalentes; não misturar instrumentações.
Não prometer uma taxa de melhora sem experimento controlado.
