# Segurança

## Autenticação

- **Senhas:** PBKDF2-SHA256, sal aleatório de 16 bytes por usuário, **100.000 iterações**. O hash é `pbkdf2-sha256$100000$<sal>$<derivado>`. O limite é o teto do runtime de produção da Cloudflare; o valor é fixado em `lib/password.ts` e coberto por teste em `tests/auth.test.ts`.
- **Política de senha:** 8 a 200 caracteres, com pelo menos uma letra e um número. Aplicada no cadastro, troca e recuperação.
- **Sessões:** token opaco aleatório de 32 bytes (base64url). Apenas o hash SHA-256 é gravado em `sessions`. Expiração de 30 dias; sessões expiradas são removidas oportunisticamente.
- **Cookie:** `orvyx_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` quando a requisição é HTTPS (`x-forwarded-proto` ou `ORVYX_APP_ORIGIN` https), `Expires` conforme a sessão.
- **Comparação:** hashes e códigos são comparados em tempo constante.
- **Recuperação:** código `XXXX-XXXX-XXXX-XXXX` (16 caracteres de alfabeto sem ambíguos). Só o hash SHA-256 com prefixo de domínio é armazenado. É de uso único: ao redefinir, um novo código é emitido; gerar manualmente invalida o anterior. A resposta de "esqueci a senha" é neutra.
- **Troca de senha:** exige senha atual, revoga todas as sessões e emite uma nova para quem trocou.
- **Exclusão de conta:** exige senha; remove usuário e dados por cascata; o cookie é limpo.

## Autorização e isolamento

- Todas as rotas privadas chamam `requireUser()` (401 sem sessão) e o layout `app/(app)` redireciona para `/login` sem usuário; a sessão expira em 30 dias e tokens inválidos/expirados são rejeitados e removidos.
- Toda consulta e escrita de dados inclui `user_id = ?` do usuário da sessão. Acessar recurso de outro usuário retorna `404` (não revela existência).
- **RLS no Supabase PostgreSQL:** a migração 5 ativa Row Level Security nas 18 tabelas (17 de dados + `_migrations`). As 16 tabelas de usuário têm a política `orvyx_owner_all` (`id = auth.uid()::text` em `users`; `user_id = auth.uid()::text` nas demais) para `authenticated`, com `WITH CHECK` impedindo escrita em nome de outro usuário. O cast explícito é obrigatório porque os IDs ORVYX são `TEXT` e o `auth.uid()` real do Supabase retorna `uuid`. `anon` não tem privilégios; a migração 6 garante que `authenticated` tenha somente `SELECT, INSERT, UPDATE, DELETE` (sem TRUNCATE/REFERENCES/TRIGGER) e que `rate_limits`/`_migrations` sejam exclusivas do papel de serviço. Testado no PostgreSQL real do Supabase (transação revertida): leitura autorizada só das próprias linhas, update/delete cruzados com 0 linhas, insert cruzado e leitura `anon` bloqueados com `42501`, UUID desconhecido vê 0 linhas; o mesmo cenário é coberto em PGlite com `auth.uid()` retornando `uuid`.
- **Autenticação e Supabase Auth:** a autenticação própria (PBKDF2 + sessões opacas) foi mantida porque os hashes existentes não são importáveis para o Supabase Auth sem reset de senha; substituí-la agora bloquearia contas. A integração futura com Supabase Auth exige plano de migração/convivência aprovado. Os usuários da autenticação própria não possuem identidade automática em `auth.users`: a RLS é defesa em profundidade e falha fechada (um JWT Supabase comum não corresponde a nenhum usuário ORVYX). O backend acessa o PostgreSQL com credencial de serviço (dono das tabelas) somente no servidor e aplica `user_id`/sessão em todas as consultas de domínio; nenhuma chave `service_role` ou `SUPABASE_DB_URL` é exposta ao frontend.
- Ferramentas têm `allowedAgents`; o runtime também verifica a lista do agente. Ferramenta não autorizada → execução falha/403.
- Aprovação em Fio de Intenção só pode ser dada pelo dono do fio e apenas para etapa pendente com ferramenta sensível.

## Proteção contra CSRF e XSS

- **CSRF:** mutações com cabeçalho `Origin` exigem mesma origem (URL da requisição, `x-forwarded-host` + `x-forwarded-proto` ou `ORVYX_APP_ORIGIN`). Origem diferente → 403. Clientes sem `Origin` continuam precisando de cookie de sessão, que não é enviado automaticamente por sites de terceiros em `fetch` cross-origin com credenciais sem CORS permissivo.
- **XSS:** React escapa conteúdo por padrão; não há `dangerouslySetInnerHTML` com dados de usuário (apenas o script fixo de tema). Entradas são validadas e limitadas por tamanho.
- **Cabeçalhos:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restritiva; `X-Powered-By` desligado. Service worker não faz cache de `/api`.

## Rate limiting

Limites fixos persistidos em `rate_limits`, compartilhados entre instâncias. Exemplos: cadastro por IP (10/hora), login, recuperação de senha, chat, criação de fios, exclusão de conta. Excedente → `429 RATE_LIMITED`.

## Segredos e criptografia

- Chaves de provedores externos são criptografadas com **AES-256-GCM**, IV aleatório de 12 bytes por operação, chave derivada por SHA-256 de `ORVYX_ENCRYPTION_KEY`. Formato `v1.<iv>.<ciphertext>`.
- A chave nunca é retornada pela API, não aparece em logs e não é exportada em `GET /api/account/export`. A interface só mostra "configurada" e permite substituir ou remover.
- Sem `ORVYX_ENCRYPTION_KEY`, salvar chave retorna `503 ENCRYPTION_UNAVAILABLE`.
- URLs base dos provedores são fixas; tentar alterar `baseUrl` retorna 400. Mensagens de erro de provedores são sanitizadas para remover tokens, chaves `key=` e prefixos conhecidos (`AIza`, `gsk_`, `sk-or-`).
- Variáveis de ambiente e segredos nunca são embutidos no bundle do cliente. Em produção, `ORVYX_ENCRYPTION_KEY` e `SUPABASE_DB_URL` ficam nos segredos do servidor (nunca `NEXT_PUBLIC_*`).
- **Banco:** a conexão Supabase usa TLS com verificação de certificado e hostname contra a raiz pública Supabase Root 2021 CA (embutida em `database/supabase-ca.ts`; fingerprint SHA-256 verificada) e pool limitado; parâmetros `sslmode` da URL são removidos para não enfraquecer a verificação. Erros do driver são convertidos em códigos estáveis sem SQL, parâmetros ou credenciais. O adaptador não registra a connection string. Não existe fallback automático para SQLite/D1: em produção sem Supabase a aplicação falha fechado (`SUPABASE_DB_URL_MISSING`), e SQLite é bloqueado em produção. O modo `ORVYX_DB=d1` é explícito e temporário para a transição/exportação; será removido após o corte autorizado.
- **Exportação temporária do D1:** `POST /api/admin/d1-export` fica oculto (404) sem `ORVYX_D1_EXPORT_TOKEN` forte (>= 24 caracteres) e exige `Authorization: Bearer <token>` comparado em tempo constante por hash SHA-256. A resposta é `no-store` e não registra dados nem token em logs. A rota, o segredo e o binding D1 devem ser removidos após a exportação e o corte autorizado.

## Auditoria

`audit_logs` registra ações relevantes (cadastro, login, logout, troca de senha, recuperação, alterações de configurações, CRUD de projetos/arquivos/fios/memórias, aprovações, exclusão de conta) com usuário, ação, recurso, IP e metadados sem segredos. Falhas de auditoria nunca derrubam a operação principal.

## Exportação e exclusão

- Exportação JSON inclui perfil, configurações, conversas, mensagens, projetos, arquivos, fios, memórias, execuções e auditoria do usuário; omite `password_hash`, `recovery_code_hash` e `api_key_encrypted`.
- Exclusão remove o usuário e, por chaves estrangeiras em cascata, sessões, configurações, conversas, mensagens, projetos, arquivos, fios, etapas, memórias, execuções, provedores e limites de rate limit por usuário.

## O que não está incluído

- Verificação de e-mail, MFA ou login social.
- Envio de e-mail transacional (recuperação por código).
- Cabeçalhos CSP completos e monitoramento de erros de terceiros.
- Rotação automática de `ORVYX_ENCRYPTION_KEY`; trocá-la exige reconfigurar as chaves de provedores.
- Auditoria de logs de acesso do servidor.

## Relato de vulnerabilidades

Não abra issue pública com detalhes exploráveis. Entre em contato pelo repositório do projeto de forma privada.
