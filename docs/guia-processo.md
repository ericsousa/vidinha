# Guia do Processo Agêntico — Como replicar o fluxo do Vidinha

Este guia documenta o processo usado para planejar, prototipar, implementar, integrar e publicar o **Vidinha** com agentes de código, combinando um **roteiro passo a passo replicável** com os **prompts reais** usados na thread principal de planejamento.

---

## Visão geral do método

O fluxo se apoia em quatro princípios simples para manter velocidade, controle e economia de tokens:

1. **Coordenador + Executores:** uma thread principal coordena o plano, mantém o estado do projeto e revisa entregas; tarefas grandes e independentes (front-end, back-end, deploy) rodam em threads externas paralelas.
2. **Contexto mínimo em arquivos:** em vez de repetir o histórico inteiro da conversa, as decisões ficam registradas em arquivos curtos na pasta `.agents/` e nas regras do `AGENTS.md`.
3. **Aprovação por etapa:** nada de código de produção começa antes de aprovar o plano e o mock-up visual.
4. **Isolamento no Git:** frentes paralelas trabalham em branches/worktrees separadas a partir de um contrato comum (`.agents/contrato.md`), evitando conflitos.

### Arquivos de coordenação no repositório

- [`AGENTS.md`](../AGENTS.md) — regras de governança (papéis, travas de commit/PR, economia de contexto).
- [`.agents/quadro.md`](../.agents/quadro.md) — status das entregas, responsáveis e links das threads.
- [`.agents/plano.md`](../.agents/plano.md) — plano dividido por etapas aprovadas.
- [`.agents/produto.md`](../.agents/produto.md) — resumo enxuto das regras de negócio.
- [`.agents/contrato.md`](../.agents/contrato.md) — contrato de API compartilhado entre front-end e back-end.

---

## Passo a passo replicável

### Etapa 1 — Estruturar regras, contexto e plano inicial (sem código)

**Objetivo:** alinhar o entendimento do projeto, criar a estrutura de coordenação (`AGENTS.md` + `.agents/`) e aprovar o escopo do dia antes de escrever qualquer linha de código.

**Prompt modelo (copie e adapte):**
> Leia `[documento-do-projeto.pdf]` como referência principal. Monte uma estrutura agêntica para trabalharmos neste projeto: crie `AGENTS.md` na raiz e a pasta `.agents/` para guardar contexto mínimo, plano e quadro de tarefas, pensando em economizar tokens. Você será o coordenador nesta thread; tarefas grandes (front-end, back-end, infraestrutura) devem ser delegadas a threads externas, e tarefas curtas a subagentes internos. Monte um planejamento inicial e diga o que vamos desenvolver hoje para eu aprovar. Não execute nada de código ainda.

**Exemplo real usado no Vidinha (Prompt 1):**
> [Vidinha-documento-de-projeto.pdf] A gente vai começar um novo projeto. Eu quero que você leia esse documento da vidinha como referência. Aqui tem todas as especificações que você precisa. Além disso, eu quero que você já monte uma estrutura agêntica para a gente trabalhar nesse projeto. Na pasta você já cria o `AGENTS.md`, cria uma pasta `.agents`. Lá você pode salvar todos os seus contextos, tudo que a gente vai ter de tarefas. E eu quero que você crie uma organização para a gente economizar tokens nesse projeto. Você, como modelo 6.3 Astra, vai ser o coordenador nessa thread. E aí a gente vai usar o Gemini Neon nas outras threads para programar e eu quero que você gerencie elas. Quando forem tarefas grandes, como de infraestrutura, front-end ou back-end, você abre uma thread externa. E se você precisar, você pode abrir subthreads internas aqui nesse chat mesmo. Faz um planejamento inicial desse projeto e me diz o que a gente vai desenvolver hoje para ir conferindo e aprovando para você. Não executa nada de código ainda.

**Critério para avançar:** `AGENTS.md` e `.agents/` criados e plano inicial revisado.

---

### Etapa 2 — Refinar requisitos e validar um mock-up leve

**Objetivo:** ajustar regras que não estavam no documento original e validar o visual/fluxo em um protótipo barato (HTML/CSS/SVG inline) antes de investir em implementação completa.

**Prompt modelo (copie e adapte):**
> Antes de implementar, vamos criar um mock-up em HTML/CSS/SVG inline (sem assets pesados, deixando espaço para ilustrações futuras) para eu aprovar o design. Inclua no plano os seguintes requisitos adicionais: `[perfis de acesso / regras novas]`. Refaça o plano com essas mudanças e use um subagente interno para gerar o primeiro mock-up.

**Exemplo real usado no Vidinha (Prompt 2):**
> Na verdade, você não entendeu bem a pasta `.agents`, você colocou o número 2, não vai ter isso, é só `.agents`. Vamos fazer o seguinte: vamos desenvolver primeiro um mock-up, um design para mim aprovar do jogo. Para economizar tokens, vamos fazer mais em HTML sem muitos assets em imagens/ilustrações, mas deixando planejado que a gente vai colocar ilustrações no futuro, pensando que são crianças que vão usar. E uma distinção que não tem no PDF: a gente vai ter níveis de acesso — crianças (perfil próprio), escolas (controla um grupo de crianças) e pai/responsável (vê só as atividades daquela criança). A sua próxima tarefa refaz esse plano com esses novos perfis e vamos abrir um subagente aqui mesmo nessa thread para trabalhar num primeiro mock-up de design da plataforma. Vai ser um site mesmo e pensa um visual lúdico para as crianças.

**Critério para avançar:** mock-up aberto no navegador e aprovado visualmente.

---

### Etapa 3 — Disparar frentes paralelas em branches/worktrees isoladas

**Objetivo:** transformar o plano aprovado em execução paralela (ex.: Front-end e Back-end ao mesmo tempo), garantindo que cada frente trabalhe em uma branch/worktree própria seguindo o mesmo `.agents/contrato.md`.

**Prompt modelo (copie e adapte):**
> Design e plano aprovados. Pode abrir as threads externas para `[frente 1]` e `[frente 2]` em paralelo. Deixe `[item adiado]` para depois. Para não haver conflito de código, crie uma branch e uma worktree isolada para cada frente e garanta que ambas sigam o mesmo contrato de API.

**Exemplo real usado no Vidinha (Prompt 3):**
> Então está aprovado esse design, está aprovado o plano também. Você pode abrir as subthreads que você planejou, de back-end e front-end. Abre os subagentes externos do Neon para trabalhar. Na infraestrutura a gente não precisa trabalhar por enquanto. Vamos trabalhar no front-end e no back-end. E para isso, para não confundir o código, você trabalha em branches separadas, cria uma branch para cada feature dessa e em duas worktrees também.

**Critério para avançar:** frentes concluídas, testes locais passando e código pronto para integração.

---

### Etapa 4 — Controlar commits, Pull Requests e merge na `main`

**Objetivo:** manter governança explícita sobre o que entra no repositório remoto, exigindo autorização clara para commits, PRs, pushes e merges.

**Prompt modelo (copie e adapte):**
> Você fica responsável por integrar as entregas. Autorizo criar os commits das frentes `[A]` e `[B]`, abrir as Pull Requests para `main`, fazer push e realizar o merge após validar os testes.

**Exemplos reais usados no Vidinha (Prompts 4 e 5):**
> Aproveite e você tem a responsabilidade também de fazer os commits. Pode fazer o commit inicial do planejamento e faz o controle das pull requests, você pode fazer push de tudo e tem autorização para fazer merge direto na `main` das branches que a gente fez.
>
> *(Após o coordenador pedir confirmação explícita conforme o `AGENTS.md`):*
> Sim, autorizo os commits e as duas PRs.

**Critério para avançar:** `main` atualizada com todas as frentes integradas.

---

### Etapa 5 — Validar o sistema integrado

**Objetivo:** confirmar que front-end e back-end funcionam juntos antes de publicar.

**Prompt modelo (copie e adapte):**
> Já dá para testar o sistema integrado? Me diga como rodar localmente e rode os testes ponta a ponta.

**Exemplo real usado no Vidinha (Prompt 6):**
> Já dá para testar o sistema?

**Critério para avançar:** testes automatizados e verificação manual aprovados.

---

### Etapa 6 — Publicar em produção (Deploy)

**Objetivo:** delegar a adaptação e publicação para um agente dedicado e autorizar o commit/push final das configurações de deploy.

**Prompt modelo (copie e adapte):**
> Abra um agente para adaptar o projeto e publicar na `[Vercel / provedor]`. Depois que estiver validado, me peça autorização para subir o commit final na `main`.

**Exemplos reais usados no Vidinha (Prompts 7, 8 e 9):**
> Abra um agente e publique na Vercel.
>
> Sobe todos os commits que a gente fez do front-end também, tudo que foi feito já para o GitHub.
>
> *(Após o coordenador pedir confirmação explícita para o commit da Vercel):*
> Sim, faça o commit e o push na `main`.

**Critério para avançar:** deploy publicado e repositório sincronizado no GitHub.

---

## Dicas práticas para o grupo

- **Comece sempre sem código:** gastar 5 minutos na Etapa 1 (`AGENTS.md` + `.agents/`) economiza muito retrabalho depois.
- **Defina um contrato antes de paralelizar:** `.agents/contrato.md` foi o que permitiu desenvolver Front-end e Back-end ao mesmo tempo sem quebrar a integração.
- **Corrija cedo:** como no Prompt 2, qualquer ajuste de escopo ou nomenclatura é barato na fase de plano/mock-up e caro depois que o código cresce.
- **Mantenha a trava de Git:** exigir confirmação explícita antes de commit/PR evita surpresas na `main`.
