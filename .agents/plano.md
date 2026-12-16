# Plano do site Vidinha

## M — Aprovar o design antes de desenvolver

Protótipo navegável local em HTML, CSS e JavaScript simples. Dados fictícios, sem cadastro ou conexão com serviços. A troca de perfil serve para comparar as telas. Não representa o fluxo de autenticação. Os números dos painéis são exemplos independentes da partida.

| Perfil | Tela inicial | O que Eric deve conseguir avaliar |
| --- | --- | --- |
| Criança | Mapa do bairro | Reconhecer a próxima tarefa, explorar a cidade e distribuir moedas nos quatro potes |
| Escola | Turma | Alternar grupos, identificar quem concluiu a atividade e abrir o progresso individual |
| Responsável | Atividades da criança vinculada | Entender as escolhas e conferir o destino das moedas, sem acessar colegas ou turmas |

M1 — Usar textos curtos, alvos grandes, cor acompanhada de rótulos e formas simples. Concentrar as ilustrações provisórias em elementos substituíveis sem alterar os controles. Testar em tela pequena e grande.

M2 — Conferir se o tom mais sóbrio dos painéis mantém a identidade do jogo. A visualização por turma e a consulta individual são a primeira proposta para a escola. Validar com Eric quais ações de gestão ficam disponíveis.

M3 — Eric avalia mapa, legibilidade, navegação e limites de cada perfil. Incorporar ajustes antes de aprovar a base técnica.

## A — Definir o dia de jogo

Aprovado por Eric. Arrumar a mochila rende 10 moedas. Distribuir entre Guardar, Necessário, Desejo e Doar. Reservar 3 para a passagem, permitir redistribuir antes da compra, comparar lanches de 2 e 4 ou pular a compra, pagar transporte e escolher quanto doar, inclusive zero. Explicar consequências sem punir. Fechar o dia com um resumo. A reserva vira gasto apenas ao pagar.

Aceite proposto com 2, 3, 4 e 1 moedas nos respectivos potes. Lanche de 2 e doação de 1 deixam 2 guardadas, 5 gastas, 1 doada e 2 livres. Lanche de 4 e nenhuma doação deixam 2 guardadas, 7 gastas e 1 livre.

## B — Front-end e back-end aprovados · [contrato local](contrato.md)

1. Infraestrutura adiada por Eric — decidir stack web, ambientes, dados mínimos e contrato de acesso. Definir quem cadastra turmas e valida o vínculo familiar. Sem perfil administrativo global previsto.
2. Back-end — autenticação e autorização no servidor para cada consulta ou alteração. Criança acessa a própria partida. Escola gerencia turmas e vínculos autorizados dentro da instituição. Responsável tem leitura somente da criança vinculada. Testar acesso direto a outro identificador, outra escola, vínculos revogados e sessões encerradas.
3. Front-end — áreas logadas por perfil, sem seletor livre. Integrar jogo e painéis ao mesmo histórico. Confirmar saldo, duplicidade de toque, reserva, retomada, resumos e navegação por teclado.
4. Integração — repetir os dois cenários de A, confrontar os relatórios e conferir isolamento entre perfis com contas de teste.

## C — Validação e expansão

Revisar consentimento e proteção de dados antes de testes com crianças. Observar compreensão, engajamento e tempo por idade com educadores e famílias. Planejar ilustrações definitivas, casinha, troco, desperdício, semana e empréstimo limitado. Preparar piloto escolar.
