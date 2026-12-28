# Demonstrações de exercícios

Os nove exemplos previamente fornecidos ficam em `private/exercises/*.enc` (AES-256-GCM, chave e nonce separados dos arquivos originais). A rota `/api/exercise-media` exige sessão Firebase válida; o cliente recebe os bytes e usa um URL de objeto temporário. A chave `FITGOAL_EXERCISE_MEDIA_KEY` é um segredo de 32 bytes em hexadecimal, exclusivamente no servidor. Não incluir a chave nem os MP4 originais no repositório. Estes exemplos não consomem a cota da RapidAPI.

A proteção não é DRM: usuários autenticados podem capturar o conteúdo. Os arquivos publicados em commits, forks, clones e deploys anteriores não são apagados por esta alteração; a remoção histórica requer decisão separada.

## Vital Animations (opcional)

Desativado por padrão. Antes de ativar, confirmar assinatura e licença da API para exibição comercial. Não baixar o catálogo de mídias em massa nem armazenar permanentemente os vídeos retornados pela API. Usar somente os endpoints licenciados enquanto o plano estiver ativo.

1. Criar/regenerar a chave no painel RapidAPI e selecionar o plano desejado.
2. Cadastrar no Preview da Vercel, como segredos, `VITAL_RAPIDAPI_KEY` e `VITAL_RAPIDAPI_HOST` (host copiado do snippet do fornecedor, sem https).
3. Definir `NEXT_PUBLIC_VITAL_API_ENABLED=true` no Preview e fazer novo deploy.
4. Testar um exercício de uma ficha ativa sem mídia local. Verificar o formato real dos endpoints e o contador RapidAPI antes de ativar Production. Nenhuma integração ao vivo foi validada sem credenciais.

O cliente não recebe a chave da API. A rota só permite correspondências conservadoras em fichas ativas, busca por demanda, cache curto de IDs/nomes e validação do tipo/tamanho de mídia. O contador Firestore reserva cada chamada antes de consultar o fornecedor: teto interno de 230 chamadas de produção e 15 de preview por janela móvel de 31 dias, além de 20 por usuário/dia. Sem chamadas de repetição automáticas. Estes limites não substituem o monitoramento do plano e do tráfego de hospedagem.

O ZIP de GIFs de terceiros não integra esta mudança: a autorização comercial dos GIFs originais não foi confirmada.

## Cobertura dos nomes da ficha
A versão Preview usa aliases em português e nomes equivalentes exatos do catálogo do provedor. Os nomes genéricos podem usar uma variação explicitamente identificada no diálogo; quando a ficha informa equipamento/posição, essa informação é respeitada. O servidor resolve a descrição a partir da ficha autenticada, inclusive para nomes repetidos. A API só é chamada ao abrir a demonstração; os limites originais permanecem. O teste das 40 posições da ficha verifica 39 candidatos com catálogo simulado, não disponibilidade real de todos os IDs do fornecedor. A descrição contraditória de tríceps na polia baixa não é mapeada para uma extensão na polia alta.
