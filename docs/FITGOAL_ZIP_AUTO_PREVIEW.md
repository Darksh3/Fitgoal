# Demonstrações automáticas — teste privado

Versão de comparação separada da main. 116 animações correspondentes a exercícios comuns, convertidas do ZIP fornecido pelo usuário para MP4 em loop, 360 × 360, mais miniaturas WebP. As imagens originais foram conferidas por nome e ID específicos do catálogo. Nomes genéricos podem usar uma variação do mesmo movimento, identificada explicitamente no diálogo; restrições explícitas de equipamento e posição continuam respeitadas. Descrições contraditórias ou variações incompatíveis não recebem um vídeo por aproximação. Os nove vídeos originais continuam como alternativa. O usuário não seleciona nem envia nenhum ZIP.

Os arquivos `private/zip-media/pack-XXX.enc` contêm segmentos criptografados com AES-256-GCM; cada mídia tem nonce aleatório, tag de autenticação e AAD vinculado ao ID e extensão. Não há GIFs ou MP4 em claro no Git, apenas pacotes cifrados. O segredo `FITGOAL_EXERCISE_MEDIA_KEY` permanece na Vercel. O endpoint exige Firebase Auth e é limitado ao ambiente Preview com a flag `NEXT_PUBLIC_FITGOAL_ZIP_PREVIEW=true` nessa branch; não funciona em Production. A mídia é entregue sob demanda com `private, no-store` e é reproduzida via URLs temporárias de objeto. Isso não é DRM: quem pode assistir a um vídeo pode capturá-lo. Não publicar aos clientes sem confirmar a licença comercial do catálogo original. O ZIP completo não foi incluído no GitHub.

A fonte contém 1.323 GIFs, mas este teste hospeda somente 116 associações validadas, não o catálogo inteiro. A API Vital fica na sua versão separada.

Testes: `node --test tests/fitgoal-exercise-media.test.mjs tests/zip-hosted-media.test.mjs`. Para testar descriptografia real local, informar o caminho do arquivo de chave como `ZIP_TEST_KEY_FILE`, sem armazenar a chave no Git.

A revisão dos 40 cartões da ficha de teste comprovou associação de 38 cartões, incluindo Face Pull (0233), desenvolvimento militar em pé (1457, pegada aberta) e elevação de quadril sem peso (3013). A prancha simples não foi localizada no ZIP e o tríceps na polia baixa tinha descrição contraditória. Os 232 segmentos foram autenticados e lidos nos testes locais.
