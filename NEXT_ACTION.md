# ORVYX — NEXT_ACTION

## Última tarefa concluída

Auditoria final independente (2026-12-26): 6 falhas reais corrigidas (orçamento do teste de conexão, prefixo `models/` do Gemini no chat, desembrulho da análise de código do CRÍTICO, motor local sempre disponível, status `error` para erro de configuração e validação de `isDefault` antes da gravação); validação completa (`typecheck`, `lint`, `npm test` com 9 arquivos / 79 testes, `build`); testes reais de Gemini, Groq e OpenRouter; preview `audit-preview-20261226-1` e produção `audit-production-20261226-1` com `schemaVersion: 4` e smoke HTTP 40/40.

## Próxima ação concreta

1. Revisar e aprovar o Pull Request da branch `sync/validated-workspace-2026-12-26` para a `main` no GitHub (`Isaacson991-hub/orvyx`). A branch foi criada a partir da `main` remota e contém os 21 arquivos divergentes validados mais a documentação corrigida.
2. Depois do merge, confirmar que `main` aponta para o commit de merge e que a CI do GitHub Actions passa.
3. Opcional: repetir o teste real do Groq quando a cota diária gratuita (100 requisições/dia) renovar.

## Pendências conhecidas

- Backup/exportação do D1 remoto não executado (acesso externo indisponível). Produção está em `audit-production-20261226-1` com `schemaVersion: 4`; o deploy foi só de código, com backup do workspace e preview validado. Obter o export antes de migrações destrutivas (ver `docs/BACKUP.md`).
- Cota diária gratuita do Groq esgotada durante os testes (HTTP 429 `rate_limit`, tratado como falha temporária); renovação no dia seguinte ou upgrade.
- Contas técnicas antigas em preview/produção preservadas e não enumeradas por falta de acesso ao D1.
- Aviso textual de seleção manual ainda diz "não está ativo ou não tem chave configurada" quando o provedor está bloqueado por erro de configuração; ajuste opcional de texto na próxima alteração de UI.

## Contexto necessário

- Produção: https://orvyx-b20gfr.freebuff.site (deploy `audit-production-20261226-1`, schema 4). Preview: https://orvyx-b20gfr-preview.freebuff.site (deploy `audit-preview-20261226-1`, schema 4).
- Site ID: `9f65b92f-102b-4d86-bcbc-49e07518df73`.
- Repositório: `Isaacson991-hub/orvyx` (branch `main` em `b89955c`; sincronização pela branch `sync/validated-workspace-2026-12-26`).
- Modelos padrão: local `orvyx-local-v1`, Gemini `gemini-3.5-flash-lite`, Groq `openai/gpt-oss-120b`, OpenRouter `openai/gpt-4o-mini`.
- Fallback: no máximo 3 tentativas, com o motor local sempre como última rede.
- Versões críticas: Next.js 16.4.6 fixo, OpenNext 1.20.12, PBKDF2 com 100.000 iterações.
- Segredos ficam no Freebuff Sites; nenhum valor de segredo deve ser escrito em arquivo, comando ou resposta.
- `docs/BACKUP.md` tem os procedimentos de backup e restauração.
- `docs/CONTINUITY.md` tem o registro completo das verificações de 2026-12-24, 2026-12-25 e 2026-12-26.
