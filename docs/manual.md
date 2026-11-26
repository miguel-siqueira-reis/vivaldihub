# Manual do vivaldihub

## Instalar

Funciona no **macOS** e no **Windows**. Requer Node 23.6+ (executa TypeScript direto). Sem dependências.

**macOS** — coloque o `vh` no PATH (troque `<repo>` pela pasta do repositório):

```bash
ln -s <repo>/bin/vh /opt/homebrew/bin/vh
```

**Windows** — em PowerShell:

```powershell
winget install OpenJS.NodeJS          # se ainda não tiver o Node
git clone <url-do-repo> $HOME\vivaldihub
[Environment]::SetEnvironmentVariable("Path", $env:Path + ";$HOME\vivaldihub\bin", "User")
```

Abra um terminal novo e rode `vh doctor`. O `bin\vh.cmd` chama o Node.

### Diferenças no Windows

- **Fechar o Vivaldi:** quando uma mudança precisa do Vivaldi fechado, o `vh` pede para você
  fechar pelo menu (**Vivaldi → Sair**) e espera. Fechar à força pode fazer o Vivaldi esquecer
  janelas da sessão; no Mac o `vh` fecha sozinho com segurança (⌘Q).
- **Trocar de workspace:** `Alt+1–9` (no Mac é `⌃1–9`). No Windows o `Ctrl` faz o papel do
  `⌘`, e `Ctrl+1–9` já troca de aba.
- **Assinatura:** o `doctor` confere a assinatura Authenticode do `vivaldi.exe` via PowerShell.
- **Update automático:** ainda não é verificado no Windows; confira nas Configurações do Vivaldi.
- O visual foi ajustado no Mac; no Windows a barra de cima tem os botões da janela à direita
  e pode precisar de ajuste fino.

## Dia a dia

| Quero… | Comando |
|---|---|
| Ver o estado | `vh status` |
| Ver se algo quebrou | `vh doctor` |
| Ver o que um perfil vai mudar, sem mudar nada | `vh switch arc --dry-run` |
| Trocar de perfil | `vh switch arc` |
| Reaplicar depois de editar um mod | `vh apply` |
| Desfazer a última mudança | `vh rollback` |
| Voltar a um ponto específico | `vh backup list` → `vh rollback <id>` |
| Salvar um ponto manualmente | `vh backup "antes de testar X"` |

- Quando uma mudança mexe nas configurações do Vivaldi, ele é **fechado e reaberto** (as abas
  são restauradas). Você confirma antes; `-y` pula a confirmação.
- Se só o CSS mudou, o Vivaldi não é fechado. Se o visual não atualizar, reinicie o Vivaldi.
- `vh rollback` sempre salva o estado atual antes de restaurar, então rodar `vh rollback`
  de novo desfaz o rollback.
- São mantidos os 20 backups mais recentes.

## Onde fica cada coisa

| O quê | Onde |
|---|---|
| Perfis, mods, base (versionado) | este repositório |
| CSS gerado (o Vivaldi lê daqui) | macOS: `~/Library/Application Support/vivaldihub/css/` · Windows: `%LOCALAPPDATA%\vivaldihub\css\` |
| Estado e backups | macOS: `~/Library/Application Support/vivaldihub/` · Windows: `%LOCALAPPDATA%\vivaldihub\` |
| Vivaldi (lido, nunca alterado) | macOS: `/Applications/Vivaldi.app` · Windows: `%LOCALAPPDATA%\Vivaldi\Application` (ou Arquivos de Programas) |

Nunca edite o CSS gerado: ele é sobrescrito a cada `apply`, e o `doctor` avisa se ele mudar.

## Camadas

O CSS é montado nesta ordem: `base` → variáveis do perfil → mods do perfil.

- **`base/base.json`**: aplicado sob qualquer perfil (performance, privacidade). Trocar de
  perfil nunca desfaz isso.
- **`profiles/<nome>/profile.json`**: aparência e layout.
- **`mods/<nome>/`**: peças reutilizáveis entre perfis.

## Criar um perfil

```json
// profiles/foco/profile.json
{
  "name": "foco",
  "description": "Mínimo, sem distrações",
  "variables": "variables.css",
  "mods": ["arc-frame"],
  "prefs": {
    "vivaldi.tabs.bar.position": "left",
    "vivaldi.status_bar.display": "off"
  }
}
```

- `prefs` usa os nomes do Vivaldi (`prefs_definitions.json` dentro do app). Enums vão pelo
  nome (`"left"`, `"off"`). O `vh` valida tudo antes de mexer: nome inexistente, tipo errado
  ou valor inválido abortam sem alterar nada.
- Só prefs `vivaldi.*` são aceitas: elas não têm a proteção anti-adulteração do Chromium,
  então editar é seguro.
- `variables.css` define as variáveis `--vh-*` dentro de `#browser`. Copie de
  `profiles/arc/variables.css`.

### Atalhos de teclado

```json
"shortcuts": {
  "COMMAND_WORKSPACE_SWITCH_1": ["ctrl+1"]
}
```

- O nome do comando é o do Vivaldi (lista em `vivaldi.actions` no Preferences). No Mac, `ctrl`
  é ⌃ e `meta` é ⌘.
- Teclas diferentes por sistema: `"COMMAND_X": { "mac": ["ctrl+1"], "win": ["alt+1"] }`. Se faltar
  o sistema, o atalho do Vivaldi fica como está.
- O `vh` muda **só** os comandos listados; os outros atalhos ficam como estão.
- Se a tecla já for usada por outro comando, ou o comando não existir, nada é alterado.
- O perfil `arc` usa `⌃1–9` (Mac) e `Alt+1–9` (Windows) para trocar de workspace.

## Criar um mod CSS

```
mods/meu-mod/
├── mod.json
└── mod.css
```

```json
{
  "name": "meu-mod",
  "type": "css",
  "description": "O que ele faz",
  "testedOn": ["8.3"],
  "selectors": ["#tabs-container", ".tab.active"]
}
```

- **Use as variáveis `--vh-*`** em vez de valores fixos, para o mod funcionar em qualquer perfil.
- **`testedOn`**: versões (major.minor) em que você conferiu o visual. O `doctor` avisa quando
  o Vivaldi passa para uma versão que não está na lista.
- **`selectors`**: os elementos da interface de que o mod depende. Na fase 2, o `vh test` vai
  verificar se eles ainda existem depois de cada update.
- Para descobrir seletores: em `vivaldi://experiments`, ligue *Allow for using CSS
  modifications*; depois abra o DevTools da interface do Vivaldi.

## Segurança

- O `vh` nunca modifica o app do Vivaldi (ver "Teste do patch" em `plano.md`). O `doctor`
  confere se a assinatura continua intacta.
- `Preferences` só é editado com o Vivaldi fechado, com gravação atômica e backup antes.
- Se o Vivaldi Sync desfizer prefs do perfil, o `doctor` avisa ("pref(s) diferente(s) do perfil").

## Extensão companheira (abas no modelo do Arc)

| Tipo de aba | Como criar | O que acontece |
|---|---|---|
| **Favorito** | Fixar a aba (botão direito → Fixar) | Bloco no topo. Nunca é arquivada |
| **Salva** | Arrastar a aba para dentro de uma pilha (pasta), ou `⌥⇧S` | Linha normal dentro da pasta. Nunca é arquivada |
| **Temporária** | Qualquer aba solta | Arquivada depois de 12h sem uso |

### Instalar (uma vez)

1. Abra `vivaldi://extensions` e ligue o **Modo do desenvolvedor**.
2. **Carregar sem compactação** → escolha a pasta `extension/` deste repositório.
3. Rode `vh doctor`: deve aparecer "Extensão companheira ativa".

Depois de mudar o código da extensão, clique em **recarregar (↻)** em `vivaldi://extensions`.
O `doctor` avisa quando a versão carregada é diferente da do repositório.

### Usar

- **Arquivo**: clique no ícone da extensão. Busca, restaura (clique na aba) e remove (×).
  No topo aparece como a extensão classifica suas abas agora; confira antes de confiar nela.
- **Clear** (`⌥⇧K` ou botão no arquivo): arquiva na hora as temporárias da janela.
- **Salvar aba** (`⌥⇧S`): move a aba atual para a pasta usada por último.
- **Buscas do Google** aparecem como `🔍 termo`.
- Configurações (tempo, hibernação, limite) ficam no fim da página do arquivo.
- Os atalhos podem ser trocados em `vivaldi://extensions/shortcuts`.

### Limitações conhecidas

- Extensões não enxergam workspaces: o **Clear** afeta as temporárias de **todas** as
  workspaces da janela (elas vão para o arquivo e podem ser restauradas), e "Salvar aba" usa a
  pasta usada por último.
- A contagem do tempo recomeça quando o Vivaldi abre.
- Hibernação vem desligada: ainda não foi testada contra a interface do Vivaldi.
