# vivaldihub

Personalização completa do [Vivaldi](https://vivaldi.com) no estilo do Arc, sem modificar o
navegador: perfis de visual e comportamento que dá para trocar com um comando, sobrevivem aos
updates e voltam atrás com um rollback. Funciona no **macOS** e no **Windows**.

- **`vh`**: CLI que aplica perfis (CSS + configurações + atalhos), faz backup/rollback e
  diagnostica problemas (`vh doctor`). Valida cada configuração contra a lista oficial da versão
  instalada do Vivaldi antes de mexer em qualquer coisa.
- **Perfil `arc`**: barra lateral de vidro com degradê, página flutuante com cantos arredondados,
  barra de cima no estilo Safari, barras que aparecem ao passar o mouse, pastas salvas com
  visual próprio e `⌃1–9` / `Alt+1–9` para trocar de workspace.
- **Extensão companheira**: abas no modelo do Arc. Fixadas e abas dentro de pastas são
  permanentes; as soltas vão para um arquivo pesquisável depois de 12h sem uso.

O app do Vivaldi nunca é alterado: o visual usa a pasta nativa de CSS do Vivaldi, e o
comportamento fica numa extensão. (No macOS 26, um Vivaldi com arquivos alterados nem abre;
detalhes em [docs/plano.md](docs/plano.md).)

## Começar

Requer Node 23.6+, sem outras dependências.

```bash
git clone https://github.com/miguel-siqueira-reis/vivaldihub
cd vivaldihub
bin/vh doctor            # Windows: bin\vh.cmd doctor
bin/vh switch arc --dry-run
bin/vh switch arc
```

Instalação no PATH, a extensão e como criar perfis e mods: [docs/manual.md](docs/manual.md).
