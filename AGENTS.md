# Vidinha

Site de educação financeira para crianças de 6 a 12 anos em escolas brasileiras. Comunicação e interface em português do Brasil.

## Autoridade e coordenação

- Antes de criar qualquer commit ou abrir qualquer pull request em qualquer repositório, pergunte ao Eric e aguarde autorização explícita para a ação. Uma única autorização pode cobrir as duas ações se a pergunta mencionar ambas. Aprovar uma implementação não autoriza nenhuma delas. Agentes delegados devolvem alterações ao coordenador sem commit ou PR.
- GPT-6.3 Astra coordena na conversa principal, apresenta etapas ao Eric, registra aprovações, distribui trabalho, verifica integração e relata resultados. Só inicie implementação dentro de uma etapa aprovada.
- Para tarefas grandes de infraestrutura, front-end ou back-end, o coordenador abre uma thread externa por frente com Gemini Neon (Antigravity, gemini-4-neon). Use subtarefas internas curtas para dúvidas ou revisões pontuais quando necessário. Se o modelo estiver indisponível, informe Eric antes de trocar.
- Somente o coordenador edita o quadro e registra decisões. Cada executor respeita os arquivos combinados. Se houver conflito ou mudança de contrato, pare a parte afetada e avise o coordenador.

## Perfis e design

- Criança joga com o próprio perfil. Escola administra apenas grupos sob sua responsabilidade. Responsável consulta somente a criança vinculada. A troca livre de perfis existe só no mock-up com dados fictícios.
- Priorize HTML, CSS e SVG inline no mock-up. Preserve pontos de substituição por ilustrações. Aprovação de design não autoriza implementação de produção.

## Contexto mínimo

1. Consulte a linha ativa em [.agents/quadro.md](.agents/quadro.md). Sem atribuição, não assuma uma tarefa pendente.
2. Leia apenas a seção indicada no plano e, se necessário, o tópico correspondente em [.agents/produto.md](.agents/produto.md). Consulte o PDF para resolver dúvidas específicas. Evite repetir a conversa, o PDF ou logs completos.
3. Ao delegar, envie ID, escopo aprovado, arquivos permitidos, dependências, referência e aceite. Se a thread não enxergar os documentos locais, inclua o trecho necessário no pedido. Não edite os mesmos arquivos em paralelo.
4. Retorne em até 150 palavras, salvo bloqueio complexo, com mudanças, arquivos, verificações realizadas, pendências e próxima decisão. O coordenador registra o link da thread no quadro e reaproveita o resumo na retomada.

Mantenha apenas contexto útil ao trabalho. Não registre dados identificáveis de crianças, credenciais ou transcrições de sessões em .agents.
