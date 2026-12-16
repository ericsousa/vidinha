# Vidinha · Front-end (B-FE)

Interface estática em HTML, CSS e JavaScript (ES Modules, sem build e sem dependências externas) seguindo o contrato local v1 (`/api`, sessão em cookie `HttpOnly`) e preservando o design aprovado em `mockup/`.

## Estrutura

Arquivos de produção (servidos pelo back-end):
- `index.html` — ponto de entrada único com cabeçalho, região de status acessível e diálogo nativo.
- `styles.css` — estilos responsivos (desktop, tablet `<=850px`, celular `<=640px`) preservando mapa do bairro, potes e painéis aprovados.
- `app.js` — inicialização via `GET /api/me`, tela de login sem seletor livre, roteamento estrito por `role` (`child`, `school`, `parent`), logout e tratamento global de `401`.
- `api.js` — cliente HTTP do contrato v1 (`credentials: 'same-origin'`, parsing de `{ error }`).
- `game.js` — dia completo da criança (`task`, `allocate`, `shop` com redistribuição, `transport`, `donate` inclusive `0`, `done` e `restart`), trava contra duplo clique e recarga automática em `409`.
- `school.js` — gestão de turmas (`GET/POST /api/classes`, `GET /api/classes/:id/children`, `PATCH /api/classes/:id/children/:childId`) e relatório individual (`GET /api/children/:id/report`).
- `parent.js` — consulta exclusiva da criança vinculada (`GET /api/family/report`), sem seleção de ID.
- `report.js` — resumo compartilhado (`Guardadas`, `Gastas`, `Doadas`, `Disponíveis = need + want + give` e `activities`).
- `ui.js` — SVGs inline substituíveis (cenário do bairro, marca e potes), escape HTML e controle de foco do `<dialog>`.

Testes isolados (nunca importados nem servidos pela produção):
- `test/mock-server.mjs` — servidor local Node.js que entrega `frontend/` (bloqueando `/test/`) e simula integralmente o contrato v1 em memória.
- `test/dom-harness.mjs` — adaptador DOM leve para executar os módulos de produção em `node:test`.
- `test/frontend.test.mjs` — suíte automatizada de integração ponta a ponta contra a API simulada.

## Como executar isoladamente (modo de teste)

Requer Node.js (testado em Node v26).

```bash
node frontend/test/mock-server.mjs
```

Acesse `http://localhost:4173` no navegador (ou defina `PORT=xxxx`).
Contas fictícias apenas no servidor simulado (senha `vidinha-local`):
- `lia` — perfil criança
- `escola` — perfil escola
- `familia` — perfil responsável vinculado a Lia

## Como rodar os testes automatizados

```bash
node --test frontend/test/frontend.test.mjs
```

Os testes verificam:
- Isolamento dos arquivos de produção (sem referência a `test/`, sem senha de teste, sem seletor livre).
- Entrega de estáticos e bloqueio de `/test/`.
- Login real, erro `401`, encerramento de sessão e logout.
- Cenários de aceite A1 (`2,3,4,1` + lanche `2` + doação `1` → `2` guardadas, `5` gastas, `1` doada, `2` livres) e A2 (`2,3,4,1` + lanche `4` + doação `0` → `2` guardadas, `7` gastas, `0` doadas, `1` livre), redistribuição em `shop`, pular lanche (`0`), reserva antes do pagamento e versão crescente ao reiniciar.
- Proteção contra duplicidade de toque, retomada após reload, recarga automática em `409`, retorno de foco acessível no `<dialog>`, criação de turma, transferência, escape anti-XSS e consistência entre jogo, escola e responsável.

## Integração com o back-end real

Quando o servidor `backend/` servir `frontend/` na mesma origem e expor as rotas `/api/*` do contrato v1, nenhuma configuração adicional é necessária no front-end.
