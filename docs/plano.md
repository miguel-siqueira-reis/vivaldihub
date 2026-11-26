# vivaldihub — Plano

Objetivo: deixar o Vivaldi totalmente personalizado (visual e fluxo parecidos com o Arc),
**rápido** e **seguro**, com ferramentas que tornam fácil trocar de customização e
sobreviver aos updates do navegador.

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Navegador | Vivaldi | Chromium, interface em HTML/CSS/JS (dá para mudar tudo), patches de segurança rápidos, empresa dos funcionários e sem VC. CEF descartado (você vira responsável pelos patches de segurança). Zen descartado (pesado no Mac). Arc descartado (empresa). |
| Ferramenta | CLI `vh` em TypeScript | Mesma linguagem dos mods. Roda direto no Node 24 (que executa `.ts`); dá para compilar com Bun em binário único depois. Sem dependências externas. |
| Visual | **CSS** na pasta nativa do Vivaldi | Usa `vivaldi.appearance.css_ui_mods_directory` e sobrevive a updates. |
| Comportamento | **Extensão companheira** (sem patch no app) | O patch no `window.html` impede o Vivaldi de abrir no macOS 26 (ver "Teste do patch"). Uma extensão descompactada, carregada do repositório, usa as APIs de abas e não toca no app. |
| Configurações | Edição do `Preferences` com o Vivaldi fechado | Atalhos, workspaces e ajustes de performance e segurança. |
| Estado e backups | `~/Library/Application Support/vivaldihub/` | Fica fora do repositório; o repositório só guarda o que é versionável. |

## Ambiente (levantado em 2026-11-24)

- Vivaldi 8.3.4191.47 (Chromium 156), em `/Applications/Vivaldi.app`
- Assinado por Vivaldi Technologies AS (Team ID `4XF3XNRN6Y`), hardened runtime
- Atualizador: Sparkle 2.10 com chave EdDSA, update automático **ligado**
- UI: `.../Vivaldi Framework.framework/Versions/<versão>/Resources/vivaldi/window.html`
  - O `window.html` já carrega `chrome://vivaldi-data/css-mods/css` (CSS nativo)
- Perfil único: `~/Library/Application Support/Vivaldi/Default`

## Estrutura do repositório

```
vivaldihub/
├── bin/vh              # atalho do CLI
├── src/                # código do CLI
├── base/               # camada fixa: segurança, privacidade, performance
├── profiles/<nome>/    # camada trocável: aparência, layout e atalhos
│   └── profile.json    #   manifest: mods usados, variáveis e prefs
├── mods/<nome>/        # peças reutilizáveis
│   └── mod.json        #   manifest: tipo (css/js), versões testadas, seletores usados
└── docs/
```

**Camadas:** `base` é sempre aplicada, e o perfil vai por cima. Trocar de perfil nunca
desfaz a segurança. Cores, raios e espaçamentos ficam em variáveis CSS, então um perfil novo é
quase só um arquivo de variáveis.

## Comandos

| Comando | O que faz | Fase |
|---|---|---|
| `vh status` | Versão, perfil ativo, estado do app | 1 ✅ |
| `vh doctor` | Diagnóstico somente leitura, com a correção sugerida | 1 ✅ |
| `vh backup` / `vh rollback` | Snapshot de Preferences, CSS e estado; volta ao anterior | 1 ✅ |
| `vh switch <perfil>` | Fecha o Vivaldi, faz backup, aplica e reabre | 1 ✅ |
| `vh apply` | Reaplica o perfil atual | 1 ✅ |
| `vh dev` | Observa os mods enquanto você edita | 2 |
| `vh test` | Testa os mods num perfil descartável | 2 |
| `vh bench` | Abertura, memória e energia antes/depois | 3 |

## Ciclo de update

Como o app não é modificado, o update do Vivaldi (Sparkle) roda normalmente e nada é desfeito.
O risco que sobra é o Vivaldi mudar as classes da interface e quebrar o CSS:

```
Vivaldi atualiza → launchd detecta a versão nova (Info.plist)
  1. checagem estática: versões testadas + seletores de cada mod
  2. teste num perfil descartável (o perfil real não é tocado)
  3. passou → marca como testado | falhou → desliga só o mod quebrado
  → notificação do macOS com o resultado
```

Regra: **o navegador nunca fica quebrado**. No pior caso um mod é desligado.

## Teste do patch (2026-11-24, macOS 26 / Vivaldi 8.3)

Feito num clone APFS do app, com perfil descartável. O app real não foi tocado.

| Cenário | Resultado |
|---|---|
| Clone sem alteração | Abre normalmente |
| Clone com `window.html` alterado | **Morto com SIGKILL** antes de criar o perfil |
| Reassinar o clone (`codesign --sign -`) | **Bloqueado pelo macOS** ("Operation not permitted") |

Observações: o Team ID continua o da Vivaldi depois do patch; só o selo de recursos do
`Vivaldi Framework.framework` quebra (`codesign --verify --strict` no framework detecta).

Conclusão: **não modificar o app.** Mesmo que fosse liberado (permissão de App Management +
reassinatura), a reassinatura troca a identidade do app: o Keychain voltaria a pedir acesso à
chave que protege senhas e cookies, e o Sparkle pode recusar updates. Isso vai contra o
objetivo de segurança. Comportamento novo vai na extensão companheira.

Limite da extensão: ela controla abas, janelas e páginas, mas **não** desenha dentro da
interface do Vivaldi. O visual da interface fica com o CSS.

## Segurança

- O app do Vivaldi nunca é modificado: assinatura da Vivaldi intacta (`vh doctor` confere).
- A extensão companheira pede só as permissões que usa (`tabs`, `storage`, `alarms`…) e vem
  do repositório; não usar extensões de mods de terceiros sem revisar.
- O `vh` guarda o hash de cada mod aplicado e o `doctor` avisa sobre divergências.
- `Preferences` só é editado com o Vivaldi **fechado** (ele regrava o arquivo ao sair).
- Atenção ao Vivaldi Sync: pode sobrescrever as prefs aplicadas pelo `vh`.
- Não segurar update de segurança por mais de poucos dias.

## Recursos planejados

- **Atalhos do Arc** (só prefs, sem JS): `⌘T` command bar, `⌘S` barra lateral,
  `⌘⇧C` copiar URL, `⌘1…9` workspaces.
### Tipos de aba (modelo do Arc)

| Tipo | No Vivaldi | Comportamento |
|---|---|---|
| **Favoritos** | Abas fixadas (blocos no topo) | Permanentes |
| **Salvas** | Abas dentro de uma pilha (acordeão = pasta com nome) | Permanentes, linhas normais com título |
| **Temporárias** | Abas soltas | Hibernam após 1h sem uso, arquivadas após 12h |

Regra: **toda aba fixada ou dentro de uma pilha é permanente**. O resto é temporário.

### Extensão companheira (`extension/`)

- **Auto-arquivar** as temporárias: hiberna (1h) → fecha e guarda no arquivo (12h). Nunca toca
  na aba ativa, em abas com áudio ou com formulário preenchido. Contagem recomeça ao reiniciar.
- **Arquivo pesquisável**: título, URL, ícone, data, workspace; restaura com um clique; últimas 500.
- **Clear**: arquiva na hora as temporárias da workspace atual (botão + atalho).
- **Ordem**: abas novas vão para baixo das pastas salvas.
- **Salvar aba**: atalho que move a aba para a pasta da workspace (se a API permitir).
- **Backup das pastas** em favoritos (`vivaldihub/<workspace>/<pasta>`), para não depender da sessão.
- **Títulos do Google**: buscas viram `🔍 termo`.
- Permissões mínimas: `tabs`, `storage`, `alarms`, `bookmarks`; host só para buscas do Google.

## Fases

1. **Fundação** ✅: estrutura, `status`, `doctor`, `backup`/`rollback`, `switch`/`apply`, camada `base`,
   perfil `arc` (CSS + prefs, visual conferido na 8.3).
2. **Comportamento:** extensão companheira + auto-arquivar, `test`, watcher no launchd.
3. **Refino:** atalhos, `bench`, `harden` (políticas), binário com Bun.
4. **Windows** ✅ (código): camada `src/lib/platform/` (mac/win); falta testar num Windows de verdade.
