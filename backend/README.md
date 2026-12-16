# Vidinha — Back-end local (`backend/`)

API local em Node.js puro (sem dependências externas) seguindo o contrato local v1 do projeto Vidinha.

## Requisitos

- Node.js 20+ (testado em Node.js 26.3.0).

## Execução local

Na raiz do repositório:

```powershell
node backend/src/server.js
```

Ou dentro de `backend/`:

```powershell
node src/server.js
```

> Em sistemas Windows onde `npm.ps1` esteja bloqueado pela política do PowerShell, use diretamente `node` (ou `npm.cmd start` / `npm.cmd test`).

Quando a pasta irmã `../frontend` existir, o servidor serve `index.html` e arquivos estáticos no mesmo domínio das rotas `/api`. Quando ausente, responde normalmente em `/api/*`.

### Variáveis de ambiente

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `VIDINHA_PORT` / `PORT` | `3000` | Porta HTTP local |
| `VIDINHA_HOST` | `127.0.0.1` | Endereço de escuta |
| `VIDINHA_DATA_FILE` | `backend/data/vidinha.json` | Arquivo de persistência local |
| `VIDINHA_FRONTEND_DIR` | `../frontend` | Pasta estática irmã a servir quando presente |
| `VIDINHA_TEST_MODE` | `true` (se `NODE_ENV !== 'production'`) | Habilita contas fictícias locais com senha `vidinha-local` |
| `VIDINHA_SESSION_TTL_MS` | `604800000` (7 dias) | Validade das sessões |

## Contas fictícias (somente em modo de teste)

Com `VIDINHA_TEST_MODE` ativo, a senha local é `vidinha-local` (armazenada apenas como hash `scrypt`). Com `VIDINHA_TEST_MODE=0` ou `NODE_ENV=production`, essas contas de teste não são criadas nem aceitas.

| Usuário | Perfil (`role`) | Vínculo inicial |
| --- | --- | --- |
| `lia` | `child` | Escola Sol Nascente (`turma-3a`) |
| `pedro` | `child` | Escola Sol Nascente (`turma-3b`) |
| `caio` | `child` | Escola Horizonte (`turma-4a`) |
| `escola` | `school` | Escola Sol Nascente (`school-1`) |
| `escola-b` | `school` | Escola Horizonte (`school-2`) |
| `familia` | `parent` | Responsável da Lia (`child-lia`) |
| `familia-pedro` | `parent` | Responsável do Pedro (`child-pedro`) |
| `familia-revogada` | `parent` | Vínculo revogado (`403` em `/api/family/report`) |
| `escola-revogada` | `school` | Vínculo escolar revogado (`403` em rotas escolares) |

## Rotas da API (`/api`)

Sessão via cookie `HttpOnly` (`vidinha_session`, `SameSite=Lax`). Erros seguem `{ "error": "..." }` (`400`, `401`, `403`, `409`).

- `POST /api/login` — `{ username, password }` -> `{ id, name, role }`
- `GET /api/me` -> `{ id, name, role }`
- `POST /api/logout` -> `204`
- `GET /api/game` (`child`) -> estado atual da partida
- `POST /api/game` (`child`) — `{ version, action, ... }` (`task`, `allocate`, `shop`, `transport`, `donate`, `restart`)
- `GET /api/classes` (`school`) -> `[{ id, name }]`
- `POST /api/classes` (`school`) — `{ name }` -> `201` `{ id, name }`
- `GET /api/classes/:id/children` (`school`) -> `[{ id, name, stage }]`
- `PATCH /api/classes/:id/children/:childId` (`school`) — `{ targetClassId }` -> `204`
- `GET /api/children/:id/report` (`school`) -> `{ name, game }`
- `GET /api/family/report` (`parent`) -> `{ name, game }`

## Como testar isoladamente (sem front-end)

### 1. Suíte automatizada (unitários + integração HTTP)

Na raiz do repositório:

```powershell
node --test backend/test/*.test.js
```

Os testes sobem instâncias locais efêmeras (`porta 0` e arquivo temporário de persistência) e verificam:

- Os dois cenários de aceite da seção A (2/3/4/1 com lanche 2 + doação 1 e lanche 4 + doação 0);
- Redistribuição em `shop`, pular lanche (`price: 0`), reserva de 3 moedas virando gasto somente em `transport` e reinício com `version` crescente;
- Duplicidade de ações sequencial e concorrente (`409` sem débito duplicado);
- Isolamento entre perfis, entre escolas e bloqueio de acesso a outro ID (`403`);
- Revogação de vínculos (familiar, matrícula e escola) e encerramento/expiração de sessão (`403` / `401`);
- Persistência em disco entre reinicializações do servidor;
- Desativação das credenciais de teste fora do modo de teste e serviço estático seguro de `frontend/` irmão.

### 2. Teste manual rápido via PowerShell (`Invoke-WebRequest`)

Com o servidor rodando em `http://127.0.0.1:3000`:

```powershell
# Login como criança (salva cookie em $session)
Invoke-WebRequest -Method Post -Uri http://127.0.0.1:3000/api/login `
  -ContentType 'application/json' `
  -Body '{"username":"lia","password":"vidinha-local"}' `
  -SessionVariable session

# Consultar estado inicial da partida
(Invoke-WebRequest -Uri http://127.0.0.1:3000/api/game -WebSession $session).Content

# Executar tarefa (version 1 -> 2)
(Invoke-WebRequest -Method Post -Uri http://127.0.0.1:3000/api/game `
  -ContentType 'application/json' `
  -Body '{"version":1,"action":"task"}' `
  -WebSession $session).Content

# Encerrar sessão
Invoke-WebRequest -Method Post -Uri http://127.0.0.1:3000/api/logout -WebSession $session
```
