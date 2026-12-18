# GLA Wanted Team Builder

Aplicação estática para montar equipes manuais por Wanted de Grand Line Adventures.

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

## Estrutura

- `js/characters.js`: dados independentes dos personagens e caminhos locais das imagens.
- `js/wanteds.js`: os 54 Wanteds e suas imagens correspondentes.
- `js/selection.js`: seleções independentes, notas por personagem e Wanted, modo opcional de uso único e lista de personagens usados que reinicia quinta às 23:59 (Brasília).
- `js/sharing.js`: links binários compactos que escolhem automaticamente a menor codificação para as equipes, atualização automática da URL e leitura retrocompatível dos links antigos.
- `js/app.js`: interface e interações.

As imagens dos personagens são hospedadas localmente em `assets/characters/` e foram obtidas da Wiki oficial do GLA.
