# Roadmap

Um módulo por vez.

- [x] **0. Protótipo:** tarefas, objetivos, missões, agenda (.ics e manual), áreas, XP, loja, importação via Claude.
- [x] **0.2:** primeira versão dos módulos de treino, alimentação, corpo, biblioteca e finanças,
  gráfico radar, hábitos ligados aos módulos e planos prontos.
- [x] **0.3:** ideias das [referências](REFERENCIAS.md): painel do dia, campo rápido, energia, foco,
  dívidas, visão do ano, desafios e lista de compras.
- [ ] **1. Publicação:** ~~deploy no Netlify~~ (feito) e service worker.
- [x] **2. Contas e dados:** login com Google, API em Netlify Functions e sincronização com o Neon
  ([configuração](NUVEM.md)).
- [ ] **2.1:** tabelas por módulo e mesclagem item a item entre aparelhos.
  - [x] finanças em tabelas, com envio só do que mudou;
  - [ ] demais módulos;
  - [ ] cópia local em IndexedDB e leitura do histórico por período.
- [x] **3. Agenda:** conexão com o Google Agenda por OAuth, com permissão de leitura e escrita, e
  leitura automática.
- [x] **3.1:** escrever as missões numa agenda separada do Google.
- [ ] **3.2:** atualizar as missões na agenda com o app fechado, e lembretes opcionais.
- [ ] **4. Claude:** conector MCP com OAuth.
- [ ] **5. Finanças:**
  - [x] importação OFX/CSV, saldo por conta e relatórios por mês;
  - [x] importar fatura de cartão e separar a fatura por categoria no orçamento e no relatório;
  - [ ] avisos de vencimento por notificação;
  - [ ] Open Finance (exige um agregador contratado).
- [ ] **6. Treino:** progressão de carga sugerida, planos de corrida por semanas, GPS ou importação
  do Strava, biblioteca de exercícios com instruções.
- [ ] **7. Alimentação:** base completa (TACO, Open Food Facts), código de barras, receitas e refeições salvas.
- [ ] **8. Biblioteca:** busca por título/ISBN com capas, citações, séries e filmes.
- [ ] **9. Estudos e profissional:** cursos, trilhas, timer de foco, marcos de carreira.
- [ ] **10. Gamificação:** chefes (objetivos grandes), missões semanais, itens e avatar.
