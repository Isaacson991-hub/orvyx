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

- Todas as rotas privadas chamam `requireUser()` (401 sem sessão).
- Toda consulta e escrita de dados inclui `user_id = ?` do usuário da sessão. Acessar recurso de outro usuário retorna `404` (não revela existência).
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
- Variáveis de ambiente e segredos nunca são embutidos no bundle do cliente. Em produção, `ORVYX_ENCRYPTION_KEY` fica nos segredos do Freebuff Sites.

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
