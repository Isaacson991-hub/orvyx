# ORVYX — NEXT_ACTION

## Última tarefa concluída

Estabilização, auditoria e confiabilidade (2026-12-25): Smart Router e segurança revistos sem alterar roteamento sem defeito; Groq validado com resposta real de sucesso (`openai/gpt-oss-120b`); mensagem órfã do chat removida em falha; overflow horizontal do dashboard corrigido; backup local validado (304 KB, integridade ok, 14 tabelas idênticas) e restauração isolada comprovada; 9 arquivos / 69 testes; smoke local e preview 40/40; preview publicado e validado; GitHub sincronizado com árvore conferida (0 divergências) e CI aprovada.

## Próxima ação concreta (bloqueada por credencial)

1. Configurar no Freebuff (Settings → Project secrets) um `CLOUDFLARE_API_TOKEN` com permissão de leitura/exportação de D1 (e `CLOUDFLARE_ACCOUNT_ID=6e5a40dd9362fb315de7ecbaad2ca12b`), ou exportar pelo painel Cloudflare.
2. Exportar e validar os backups D1 de produção e preview (`docs/BACKUP.md`):
   - produção: database_id `b9988225-a061-41a9-9fd9-24b7a2e6b482`
   - preview: database_id `a448f92a-7e65-4d83-a9db-c30c99e53e85`
3. Testar restauração em banco D1 isolado e comparar contagens.
4. Com backup comprovado e autorização operacional, publicar em produção o código já validado no preview (`sites_setup prepare_next` + `sites deploy environment=production`), depois rodar smoke e E2E real em produção.
5. Opcional: listar/remover contas técnicas antigas via console/exportação D1 (nunca por adivinhação de IDs; preservar contas legítimas).

## Pendências conhecidas

- Backup/exportação do D1 remoto não executado (sem credencial Cloudflare); deploy de produção bloqueado por esse critério. Produção segue em `prod-20261224-routingfix-2` (schema 2).
- Gemini e OpenRouter sem credencial; Groq validado com sucesso real e falha controlada.
- Provedores já salvos com `llama-3.3-70b-versatile` precisam que o usuário escolha outro modelo na tela Provedores.

## Contexto necessário

- Produção: https://orvyx-b20gfr.freebuff.site. Preview: https://orvyx-b20gfr-preview.freebuff.site.
- Site ID: `9f65b92f-102b-4d86-bcbc-49e07518df73`.
- Repositório: `Isaacson991-hub/orvyx` (branch `main`).
- Versões críticas: Next.js 16.4.6 fixo, OpenNext 1.20.12, PBKDF2 com 100.000 iterações.
- Segredos ficam no Freebuff Sites; nenhum valor de segredo deve ser escrito em arquivo, comando ou resposta.
- `docs/BACKUP.md` tem os procedimentos de backup e restauração.
- `docs/CONTINUITY.md` tem o registro completo das verificações de 2026-12-24 e 2026-12-25.
