# FitGoal – preview ZIP local

Esta versão experimental é independente da API Vital. Depois de entrar no FitGoal e abrir **Treino**, escolha a opção **Selecionar ZIP** e selecione o arquivo original `exercises-gifs-main.zip` no dispositivo. Nenhum conteúdo do ZIP é enviado ao servidor, gravado em storage, incluído no GitHub ou incorporado ao deploy. Ao abandonar a página, será necessário selecionar o arquivo novamente.

O leitor abre somente o diretório central e o CSV, por meio de fatias do arquivo; o GIF correspondente é extraído sob demanda. Há limites de tamanho, verificação de CRC, validação de tipo e rejeição de caminhos inválidos. O player mostra o nome original e ID do arquivo para conferência.

O ZIP fornecido contém 1.324 linhas no CSV, sendo 1.323 com GIF. Os IDs deste ZIP são de um catálogo diferente do catálogo Vital. Por exemplo, cadeira extensora é `0585` no ZIP, enquanto `0168` corresponde a outro movimento. A seleção em português usa 103 grupos de aliases conservadores, confirmados pelo ID e nome completo original no CSV. Nomes canônicos em inglês são aceitos quando a correspondência é única. Não há associação por grupo muscular ou substring; exercícios ambíguos ficam sem GIF, com fallback apenas aos nove vídeos locais já existentes quando houver correspondência. O preview não chama a API Vital: o POST do endpoint de mídia retorna indisponível.

Os 103 grupos de movimentos tiveram seus IDs e nomes conferidos automaticamente no ZIP original, e quadros representativos foram auditados visualmente; imagens suspeitas foram excluídas. Isso não transforma o ZIP num catálogo comercial autorizado: a licença do código do repositório de origem não comprova a licença dos GIFs. Não distribuir ou publicar os GIFs sem confirmar a licença dos detentores dos direitos.

Testes locais:

```sh
node --experimental-strip-types --test tests/fitgoal-exercise-media.test.mjs tests/local-exercise-zip.test.mjs
ZIP_FIXTURE="/path/exercises-gifs-main.zip" node --experimental-strip-types --test tests/local-exercise-zip.test.mjs
```
