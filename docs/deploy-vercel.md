# Publicação da Vidinha na Vercel (Demo V1)

Este guia documenta a adaptação mínima para publicar o site estático (`frontend/`) e a API Node.js serverless (`api/index.mjs`) da Vidinha na Vercel com dados exclusivamente fictícios, preservando integralmente a execução local.

## O que é publicado e o que fica de fora

- **Site estático (`outputDirectory: "dist-frontend"`)**: o `buildCommand` em [vercel.json](../vercel.json) copia apenas os arquivos de produção no topo de `frontend/` (`index.html`, `styles.css`, `api.js`, `app.js`, `game.js`, `parent.js`, `report.js`, `school.js`, `ui.js`), excluindo `frontend/test/` e `frontend/README.md`.
- **API serverless (`api/index.mjs`)**: recebe todas as chamadas `/api/*` via rewrite em [vercel.json](../vercel.json), preservando a URL original (`/api/login`, `/api/me`, `/api/game`, `/api/classes/...`, `/api/family/report`, etc.) e aplicando `Secure; HttpOnly; SameSite=Lax` no cookie de sessão.
- **Exclusões (`.vercelignore`)**: `.agents`, `AGENTS.md`, `README.md`, `docs`, `mockup`, `backend/data`, `backend/test`, `backend/README.md`, `frontend/test`, `frontend/README.md`, `*.pdf` e `*.tmp` não são enviados nem publicados.

## Variáveis de ambiente na Vercel

Configure estas variáveis no projeto da Vercel (Production e/ou Preview):

| Variável | Obrigatória | Exemplo / Requisito | Finalidade |
| --- | --- | --- | --- |
| `VIDINHA_DEMO_MODE` | Sim (para demo) | `true` | Ativa o seed com dados exclusivamente fictícios na nuvem. |
| `VIDINHA_DEMO_PASSWORD` | Sim (para demo) | Senha forte (mín. 12 caracteres, ≥3 tipos entre minúscula/maiúscula/número/símbolo) | Senha das contas fictícias na demo. Nunca aceita `vidinha-local` nem senhas fracas (falha fechada com HTTP `503` em `/api/login`). |
| `VIDINHA_SESSION_SECRET` | Recomendada | Segredo aleatório com ≥32 caracteres (ex.: `openssl rand -hex 32`) | Assina cookies de sessão com HMAC-SHA256 para manter a sessão válida entre instâncias e *cold starts*. |
| `VIDINHA_SESSION_TTL_MS` | Opcional | `604800000` (7 dias) | Validade das sessões em milissegundos. |

> **Regra de segurança na nuvem**: quando `VERCEL` está presente (ou via `api/index.mjs`), o modo de teste local (`VIDINHA_TEST_MODE`) e a senha local `vidinha-local` são **sempre desativados e rejeitados**, mesmo se `VIDINHA_TEST_MODE=1` for configurado por engano.

## Contas fictícias da demo

Todas as contas usam exclusivamente nomes e escolas fictícios, com a senha configurada em `VIDINHA_DEMO_PASSWORD`:

- **Crianças**: `lia`, `pedro`, `caio`
- **Escolas**: `escola` (Escola Sol Nascente), `escola-b` (Escola Horizonte), `escola-revogada` (vínculo revogado)
- **Responsáveis**: `familia` (Lia), `familia-pedro` (Pedro), `familia-revogada` (vínculo revogado)

## Persistência e limites de `/tmp` na Vercel

Sem serviços pagos ou banco externo na V1, a API na Vercel grava o arquivo JSON em `/tmp/vidinha-demo.json` (via `os.tmpdir()`):

1. **Efêmero e isolado por instância**: `/tmp` pertence a cada instância serverless individual (limite típico de 512 MB) e não é compartilhado entre instâncias simultâneas.
2. **Perda de estado em *cold start* / reciclagem / novo deploy**: progresso de partidas, novas turmas e transferências persistem apenas enquanto a mesma instância permanecer quente (*warm*). Em *cold start* ou troca de instância, os dados retornam ao seed fictício inicial.
3. **Concorrência entre instâncias**: se o navegador trocar de instância no meio de uma partida, a versão do jogo na nova instância pode voltar a `1` e retornar `409`; o front-end já trata `409` recarregando o estado atual automaticamente.
4. **Sessão com `VIDINHA_SESSION_SECRET`**: quando configurado, o cookie de sessão assinado (HMAC-SHA256) continua válido entre instâncias e *cold starts*, evitando deslogar o usuário ao alternar instâncias. A revogação server-side do cookie encerrado em `POST /api/logout` permanece limitada à instância que registrou o logout (o navegador ainda limpa o cookie imediatamente via `Max-Age=0`).
5. **Evolução futura (piloto/produção)**: para uso real com escolas e crianças, substituir o armazenamento em `/tmp` por banco de dados persistente compartilhado.

## Execução local preservada

Nada muda no fluxo local:

```powershell
node backend/src/server.js
```

O servidor local continua usando `backend/data/vidinha.json`, servindo `frontend/` diretamente e aceitando `vidinha-local` apenas em modo local (`VIDINHA_TEST_MODE`).
