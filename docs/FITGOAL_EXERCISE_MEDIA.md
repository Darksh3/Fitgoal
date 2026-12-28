# Demonstrações de exercícios

Primeiro lote de nove amostras MP4 fornecidas pelo responsável do FitGoal. O responsável confirmou que são amostras gratuitas autorizadas para uso no app, sem crédito exigido. A licença original não foi fornecida para verificação independente; não generalizar essa autorização a outros arquivos ou ao catálogo completo.

- MP4 H.264, 720 × 720, 24 FPS, sem áudio, fast-start e miniatura WebP de 240 × 240.
- Arquivos locais `public/exercises/<id>.*`; o vídeo é carregado apenas ao abrir a demonstração.
- `lib/exercise-media.ts` associa variantes por aliases exatos normalizados. Sem correspondência, não mostramos um vídeo de um exercício diferente.
- As prescrições e dados do cliente não são modificados.
- Para adicionar novos vídeos: verificar autorização, validar visualmente o movimento e sua variante, atribuir um ID único, comprimir, cadastrar aliases explícitos e testar.
- Não adotar as descrições e instruções do JSON recebido automaticamente; exigem revisão técnica separada.
