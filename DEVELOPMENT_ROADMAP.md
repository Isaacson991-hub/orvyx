# ORVYX — DEVELOPMENT_ROADMAP

Legenda: [x] concluído, [~] em andamento, [ ] pendente, [!] bloqueado.

| Fase | Estado | Observação |
| --- | --- | --- |
| 1. Planejamento | [x] | Arquitetura, tecnologias, banco e hospedagem definidos. |
| 2. Fundação | [x] | Estrutura, banco, migrações, autenticação e segurança implementados e testados. |
| 3. Inteligência | [x] | Motor local, provedores opcionais, 17 ferramentas e testes. |
| 4. Agentes e memória | [x] | Nove agentes, runtime, memória em três camadas persistente e isolada. |
| 5. Fios de Intenção | [x] | Planejamento, dependências, aprovação, retomada, cancelamento e recuperação. |
| 6. Interface | [x] | Design system, PWA, landing, auth, dashboard, chat, agentes, projetos, fios, memória, provedores, configurações. |
| 7. Integração | [x] | Rotas de API e ligação completa interface ↔ backend. |
| 8. Testes | [x] | 45 testes Vitest, 33 verificações de fumaça HTTP em local, Workers local, preview e produção, typecheck, lint e build. |
| 9. GitHub | [x] | Código enviado para `main`, árvore remota verificada (161 arquivos idênticos) e CI aprovada. |
| 10. Publicação | [x] | D1 em preview/produção, build OpenNext 1.20.12, deploy, segredo, produção publicada e validada. |
| 11. Validação final | [x] | Produção testada ponta a ponta; documentação e relatório final. |
| 12. Inteligência universal | [x] | Smart Router, 12 módulos em `intelligence/`, estratégias Adaptive/Local First/Single Provider, pontuação adaptativa, avaliação, fallback, contexto com privacidade, transparência na UI e analytics; migração 2. Auditado em 2026-12-24 (67 testes, smoke 40/40, ESLint 0/0, revisão visual móvel e desktop). |
| 13. Deploy da inteligência universal | [x] | Código enviado ao GitHub preservando histórico; preview e produção publicados com `schemaVersion: 2`, smoke 40/40, E2E real em produção e migração 2 validada com dados pré-existentes no preview. |
| 14. Auditoria final independente | [x] | 6 falhas reais corrigidas; 9 arquivos / 79 testes; testes reais de Gemini, Groq e OpenRouter; migração 4 (`schemaVersion: 4`); preview e produção `audit-*-20261226-1` com smoke 40/40. |
| 15. Sincronização oficial com GitHub | [~] | Branch `sync/validated-workspace-2026-12-26` atualizada até `2110a03` (34 commits, 56 arquivos, +3431/−288; migração Supabase incluída); PR #1 aberto, `mergeable` e CI `verify` aprovada (execução 52413106536); aguarda autorização humana para merge na `main` (`b89955c`). |
| 16. Persistência Supabase PostgreSQL | [~] | Conexão real validada; migrações 1–6 aplicadas no Supabase (schema 6, RLS, privilégios mínimos); fluxo de domínio, RLS e transferência testados no PostgreSQL real; schema público sem dados. Importação real bloqueada pela exportação do D1 remoto (sem credenciais Cloudflare). |
| 17. Prontidão de produção | [~] | Código/testes/build aprovados; D1 segue como fallback legado intacto. Corte de produção para Supabase e retirada do D1 aguardam exportação/importação do D1 e autorização explícita. |

## Marcos concluídos

- [x] Site e repositório criados.
- [x] Núcleo, agentes, memória, fios, ferramentas e provedores codificados.
- [x] Primeiro build de produção local.
- [x] Primeiro deploy em preview e teste no runtime Workers.
- [x] Publicação em produção com D1 e segredo.
- [x] Teste de fumaça 33/33 em produção.
- [x] Documentação técnica completa e workflow de CI.
- [x] Push final no GitHub com código verificado (161 arquivos, zero divergências, CI aprovada).
- [x] Smart Router universal implementado e verificado localmente (build, 67 testes, smoke 40/40, ESLint 0 avisos, revisão visual).
- [x] Publicar a versão com Smart Router e migração 2 em preview/produção e enviar ao GitHub (2026-12-24; commits e validações em `docs/CONTINUITY.md`).
- [x] Auditoria final independente, correção de 6 falhas reais, migração 4, 79 testes e publicação validada em preview/produção (2026-12-26).
- [x] Adaptador PostgreSQL/Supabase, migrações 1–5 com RLS, transferência verificável e testes com PGlite (2026-12-28; 90 testes, 89 aprovados + 1 ignorado).
- [x] Conexão real Supabase, TLS com CA pública, migrações 1–6 (cast `auth.uid()::text` e privilégios mínimos), RLS real, fluxo de domínio real, transferência em schemas temporários reais, `close()` com espera e fallback seguro (2026-12-29; 91 testes com live).
- [ ] Exportar o D1 remoto (credenciais Cloudflare ou suporte Freebuff Sites) e importar no Supabase com verificação de contagens/checksums/FKs/titularidade.
- [ ] Aprovar Pull Request #1 (`sync/validated-workspace-2026-12-26`) e confirmar CI verde na `main`.
- [x] Projeto Supabase saudável e `SUPABASE_DB_URL`/`ORVYX_DB=supabase` configurados como segredos de servidor; schema 6 aplicado e validado.
- [ ] Executar a migração real dos dados do D1 → Supabase após obter a exportação do D1.
- [ ] Após importação validada e autorização explícita: migrar produção, validar smoke/health (`Supabase PostgreSQL`, schema 6) e só então planejar a retirada do D1.

## Próximos passos possíveis (não solicitados nesta entrega)

- [ ] Backup exportado do D1 remoto antes de novas migrações (sem credenciais Cloudflare/wrangler na sessão; migração 2 é aditiva e validada em cópia v1).
- [ ] Repetir o teste real do Groq quando a cota diária gratuita renovar (já validado com resposta real em 2026-12-25 e 2026-12-26; a cota de 100 requisições/dia foi atingida nos testes).
- [ ] Serviço de e-mail para verificação de conta e recuperação de senha.
- [ ] Isolamento visual (screenshots automatizados) em diferentes tamanhos de tela.
- [ ] Exportação/importação de projetos e conversas.
- [ ] Limpeza administrativa de contas de teste.
- [ ] Testes de carga e observabilidade de erros em produção.
