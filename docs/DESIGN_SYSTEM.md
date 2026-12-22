# Design system

Identidade **ORVYX — Autonomous Intelligence Platform**: técnica, precisa, escura por padrão, com detalhes em violeta, gelo ou aurora. O símbolo é um hexágono com núcleo em losango (`public/symbol.svg`, `public/logo.svg`, componentes `components/logo.tsx`).

## Tokens

Definidos em `app/globals.css` com variáveis CSS:

- Superfícies: `--bg`, `--bg-elevated`, `--surface`, `--surface-2`, `--surface-3`.
- Texto: `--text`, `--text-soft`, `--muted`, `--faint`.
- Bordas: `--border`, `--border-strong`.
- Estados: `--success`, `--warning`, `--danger`, `--info`.
- Acento: `--accent`, `--accent-strong`, `--accent-soft`.
- Sombras: `--shadow-card`, `--shadow-pop`.

Atributos no `<html>`:

| Atributo | Valores | Efeito |
|---|---|---|
| `data-theme` | `obsidian` (padrão), `ivory` | Tema escuro ou claro |
| `data-accent` | `violet` (padrão), `ice`, `aurora` | Cor de destaque |
| `data-reduced-motion` | `true` | Reduz animações e transições |

`applyAppearance(theme, accent, reducedMotion)` em `components/theme-script.tsx` aplica e persiste em `localStorage`. O `ThemeScript` evita "flash" de tema errado no carregamento. Em Configurações, a aparência é salva também na conta e reaplicada ao carregar em outro dispositivo.

## Componentes base

`components/ui.tsx`:

- `Badge` com tons `violet`, `green`, `amber`, `red`, `blue`, `pink`, `gray`.
- `PageHeader` com sobrancelha, título, descrição e ações.
- `ErrorBanner` com ação de tentar novamente.
- `EmptyState` com ícone, texto e ação.
- `Modal` em portal, fecha com `Esc` ou clique no fundo, bloqueia rolagem.
- `CopyButton`, `Spinner`, `LoadingBlock` (esqueleto).

Classes utilitárias em `app/globals.css`: `.page`, `.card`, `.card-pad`, `.card-hover`, `.btn` (`btn-primary`, `btn-secondary`, `btn-ghost`, `btn-danger`, `btn-sm`, `btn-icon`), `.input`, `.textarea`, `.select`, `.field`, `.label`, `.hint`, `.form-error`, `.notice` (`notice-success`, `notice-warn`, `notice-danger`, `.notice-info`), `.badge`, `.subnav`, `.kv-row`, `.stat-value`, `.section-title`, `.code-block`, `.data-table`, `.checkbox-row`, `.skeleton`, `.spinner`, `.msg-user`, `.msg-assistant`, `.chat-*`, `.lp-*`, `.auth-*`, `.modal-*`, `.bottom-nav`.

## Marca e ícones

- `scripts/generate-icons.ts` usa `sharp` para gerar `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `favicon-32.png`, `favicon.svg`, `app/apple-icon.png` e `app/icon.svg` a partir dos SVGs.
- Manifest em `public/manifest.webmanifest` (nome, cores, `display: standalone`, ícones comuns e maskable).
- Fontes self-hosted via `@fontsource-variable/manrope` (texto) e `@fontsource-variable/jetbrains-mono` (código, métricas). Não há requisição a fontes externas.

## Layout e responsividade

- **Landing (`/`)**: narrativa do produto, capacidades reais, arquitetura, limites e chamadas para cadastro/login. Funciona sem sessão.
- **Autenticação (`/login`, `/register`, `/forgot`)**: cartões centrados, código de recuperação com cópia, medidor simples de força.
- **Workspace autenticado**: `AppShell` com barra lateral fixa em telas ≥ 1024 px; em telas menores, barra superior com menu que abre um drawer, e navegação inferior com Dashboard, Chat, Fios, Projetos e Memória.
- **Chat**: histórico lateral em telas largas e drawer em telas pequenas; área de mensagens com rolagem interna; compositor fixo com anexo, seletor de motor, enviar e parar; cartões de resultado estruturado (matemática, CSV, JSON, código, documento, fio, memória, projetos, provedores) e detalhes técnicos recolhíveis.
- **Fios**: lista com filtros por estado e progresso; detalhe com objetivo, estado, aprovação pendente, etapas numeradas, dependências, resultado comprovado, limitações e dados técnicos.
- **Memória**: cartões de camada com contadores, filtros, busca local, criação/edição, exclusão e limpeza por camada.
- **Provedores**: cartões por provedor, estado, teste de conexão com latência, configuração em modal, padrão e ações rápidas.
- **Configurações**: perfis, aparência com pré-visualização, preferências, segurança, exportação, limpeza de memória e exclusão de conta.

## Acessibilidade

- Rótulos explícitos em campos, `aria-label` em botões de ícone, `aria-current` na navegação, `aria-modal` e `role="dialog"` em modais, `role="tab"`/`aria-selected` em filtros, `aria-live` em cópia e mensagens de estado.
- Foco visível por contorno (`:focus-visible`).
- Contraste alto no tema Obsidian; o tema Ivory usa paleta quente com texto escuro.
- Modo de movimento reduzido respeitado por CSS e preferência salva.

## PWA

- `public/sw.js`: instala, remove caches antigos, não intercepta `/api`, navegação em falha cai em `/offline`, assets estáticos usam cache com atualização em segundo plano.
- Registro do service worker apenas em produção.
- `app/offline/page.tsx` explica o estado offline e oferece tentar novamente.
