# GLA | Picks para Wanteds

Aplicação estática para organizar pools de personagens disponíveis para lutas 1v1 contra os Wanteds de Grand Line Adventures.

## Executar localmente

Qualquer servidor estático é suficiente. Por exemplo:

```bash
python -m http.server 8000
```

Depois, acesse `http://localhost:8000`.

## Publicar no GitHub Pages

1. Faça o push deste diretório para o branch principal.
2. Em **Settings > Pages**, selecione **Deploy from a branch**.
3. Escolha o branch principal e a pasta raiz.
4. Use os caminhos relativos já presentes no projeto.
5. Para habilitar novos compartilhamentos, publique também a API Cloudflare descrita em [`worker/README.md`](./worker/README.md) e configure a URL pública em `js/share-config.js`.

Sem uma API configurada, a aplicação continua funcionando localmente e ainda abre os links antigos, mas não consegue criar compartilhamentos remotos.

## Compartilhamento

As novas URLs usam apenas um identificador aleatório de 16 caracteres (`?s=...`). A configuração completa — picks por Wanted, melhor pick destacado e notas dos personagens e dos Wanteds — é validada e armazenada no Cloudflare Worker, com persistência no Cloudflare KV e sem expiração automática. O Durable Object associado ao identificador serializa a criação e evita sobrescritas em colisões.

Exemplo de produção: `https://sanzenkai01.github.io/?s=Ab3Xk9QpLm2aC7dE` (49 caracteres; o identificador é ilustrativo).

O frontend continua mantendo as seleções, destaques de melhor pick e notas normais no `localStorage`. Cada Wanted pode ter um único personagem marcado como melhor pick. O compartilhamento remoto é um instantâneo independente: abrir um link carrega a configuração compartilhada para a aplicação; gerar outro link cria outro instantâneo. A API precisa estar implantada e `window.GLA_SHARE_API_URL` configurada para criar ou carregar links `?s=...`.

Links antigos com `d`/`data`, `n` e `wanted` continuam sendo lidos pelo frontend.

Para executar os testes sem dependências adicionais:

```bash
node --test test/sharing.test.mjs worker/test/share-api.test.mjs
```

## Estrutura

- `js/characters.js`: dados independentes dos personagens e caminhos locais das imagens.
- `js/wanteds.js`: os 54 Wanteds e suas imagens correspondentes.
- `js/selection.js`: seleções independentes, destaque de melhor pick por Wanted, notas por personagem e Wanted, modo opcional de uso único e lista de personagens usados que reinicia quinta às 23:59 (Brasília).
- `js/sharing.js`: compartilhamentos remotos por identificador, atualização automática da URL e leitura retrocompatível dos formatos anteriores.
- `js/share-config.js`: URL configurável da API Cloudflare (vazia até publicar e configurar o Worker).
- `worker/`: API Cloudflare Worker, configuração para KV e Durable Objects, instruções e testes.
- `js/app.js`: interface e interações.

As imagens dos personagens são hospedadas localmente em `assets/characters/` e foram obtidas da Wiki oficial do GLA.
