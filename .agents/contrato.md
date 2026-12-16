# B — Contrato local v1

Mesmo domínio, JSON, sessão via cookie HttpOnly. Erros {error:string}, 401 sem sessão, 403 sem permissão, 409 conflito, 400 inválido. IDs strings. Rotas sob /api.

- POST /login {username,password} e GET /me retornam {id,name,role:'child'|'school'|'parent'}. POST /logout retorna 204. Exemplos fictícios lia, escola e familia. Senha vidinha-local apenas em modo de teste.
- GET /game para criança e POST /game {version,action,...campos} retornam {version:number,stage:'task'|'allocate'|'shop'|'transport'|'donate'|'done',earned:number,pots:{save,need,want,give},snack:null|0|2|4,spent:number,donated:number,activities:string[]}. Potes são saldos atuais inteiros. Ações task, allocate com pots, shop com price (0,2,4), transport, donate com amount, restart após done. Permitir allocate também em shop. Apenas want paga lanche e need paga transporte. Versão crescente inclusive ao reiniciar. Recarregar em 409.
- GET /classes retorna [{id,name}]. GET /classes/:id/children retorna [{id,name,stage}]. POST /classes {name} retorna {id,name}. PATCH /classes/:id/children/:childId {targetClassId} transfere dentro da escola autorizada e retorna 204.
- GET /children/:id/report para escola e GET /family/report para responsável retornam {name,game} com o mesmo estado. Saldo livre = need + want + give. Responsável nunca escolhe ID.
- Front-end em frontend/ com index.html e recursos estáticos. Back-end em backend/ com Node.js local, servir frontend/ irmão quando presente. Sem deploy. Cada frente documenta como testar isoladamente.
