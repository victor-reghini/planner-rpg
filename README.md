# Planner RPG

Planner anual no estilo RPG: um planner, habit tracker e life tracker em que o desenvolvimento pessoal
funciona como um jogo. Suas tarefas e objetivos viram missões diárias, ajustadas à sua agenda.

- **App:** https://planner-rpg.netlify.app
- **Versão:** 0.11.0 ([histórico de alterações](CHANGELOG.md))
- **Estado:** protótipo em evolução, um módulo por vez ([roadmap](docs/ROADMAP.md))

## O que o app faz

| Área | Recursos |
|---|---|
| Hoje | Missões do dia, anel de progresso, semana, campo rápido, água, foco, energia e humor |
| Plano | Tarefas, hábitos, objetivos, planos prontos e desafios |
| Agenda | Google Agenda sincronizado, compromissos manuais, importação de `.ics` e contas a vencer |
| Treino | Rotinas, sessão ao vivo com descanso, corrida, histórico e recordes |
| Alimentação | Refeições, calorias e macros, água e lista de compras |
| Corpo | Peso, percentual de gordura e medidas |
| Biblioteca | Livros, progresso de leitura e resenhas |
| Finanças | Lançamentos, contas, assinaturas, cartão, dívidas e "posso comprar?"; extrato OFX/CSV, saldo por conta e relatório mensal; fatura do cartão (OFX, CSV ou PDF com senha) por categoria |
| Herói | Níveis, moedas, conquistas, gráfico radar, visão do ano e loja de recompensas |

Hábitos ligados a um módulo (água, treino, leitura e outros) se concluem sozinhos quando o registro
é feito no módulo.

## Como usar

1. Abra o app. O primeiro acesso mostra dados de exemplo; toque em **Começar do zero**.
2. Cadastre tarefas e objetivos em **Plano** e compromissos em **Agenda**.
3. Para usar em mais de um aparelho, entre com Google em **Herói → Conta**.
4. Com login, toque em **Agenda → Conectar Google Agenda** e autorize o acesso. Depois, se quiser ver as
   missões no calendário, toque em **Enviar missões para a agenda**.
5. No celular, use "Adicionar à tela de início". Ainda não há uso offline do site.

Sem login, os dados ficam só no navegador; faça backup em **Herói**. Com login, só os e-mails
liberados na configuração usam a nuvem.

## Informações técnicas

### Stack

| Camada | Tecnologia |
|---|---|
| Interface | React 19, TypeScript 7, Vite 8, CSS próprio |
| Login | Firebase Authentication (Google) |
| API | Netlify Functions (`/api/state` e `/api/google/*`) |
| Agenda | Google Calendar API, OAuth 2.0 com acesso offline |
| Banco | Neon (PostgreSQL), via `@neondatabase/serverless` |
| Testes | Vitest 5, com PGlite como Postgres nos testes da API |
| Hospedagem | Netlify, com deploy automático a cada push na `main` |
| Node | 22 |

### Arquitetura

```mermaid
graph LR
  A[App React<br/>cópia local] -->|login| F[Firebase Auth]
  A -->|ID token| N[Netlify Function<br/>/api/state]
  N -->|SQL| D[(Neon Postgres)]
  A -->|ID token| C[Netlify Function<br/>/api/google]
  C -->|token cifrado| D
  C -->|OAuth| G[Google Agenda]
```

- O navegador não acessa o banco. A função confere o ID token e usa apenas o usuário do token.
- Finanças ficam em tabelas (`fin_*`), uma linha por lançamento; o restante, num documento por usuário
  na tabela `app_state`. Há um número de revisão: gravação baseada em revisão antiga é recusada, e o
  app pergunta qual versão manter.
- Os compromissos do Google ficam num cache do aparelho, fora do documento salvo. O token de acesso
  fica cifrado no banco e não chega ao navegador.
- As missões vão para uma agenda própria, "Planner RPG", que o app não lê como compromisso. Elas são
  atualizadas enquanto o app está aberto, e edições feitas nessa agenda podem ser sobrescritas.

### Estrutura

```
src/domain/          regras puras e testadas (missões, XP, finanças, treino, nutrição)
src/store/           cópia local dos dados
src/cloud/           login e sincronização
src/ui/              telas
server/              API: confere o token, grava documento e tabelas e fala com o Google Agenda
netlify/functions/   ponto de entrada da API
db/                  desenho das tabelas em uso e proposta para os próximos módulos
docs/                documentação
```

### Rodar

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run build
```

`npm run dev` roda sem a API. Para testar login e sincronização localmente, veja
[docs/NUVEM.md](docs/NUVEM.md).

### Variáveis de ambiente (Netlify)

| Nome | Uso |
|---|---|
| `VITE_FIREBASE_API_KEY` | configuração pública do app web do Firebase |
| `VITE_FIREBASE_PROJECT_ID` | projeto do Firebase (app e API) |
| `DATABASE_URL` | conexão com o Neon (secreta) |
| `ALLOWED_EMAILS` | contas que podem usar a nuvem |
| `GOOGLE_CLIENT_ID` | cliente OAuth usado para conectar a agenda |
| `GOOGLE_CLIENT_SECRET` | segredo desse cliente; também protege os tokens guardados |

Sem as variáveis, o app funciona só no navegador.

## Documentação

- [Changelog](CHANGELOG.md)
- [Roadmap](docs/ROADMAP.md)
- [Arquitetura e regras das missões](docs/ARQUITETURA.md)
- [Login e banco de dados](docs/NUVEM.md)
- [Integração com o Claude](docs/INTEGRACAO-CLAUDE.md)
- [Referências visuais](docs/REFERENCIAS.md)
- [Esquema do banco proposto](db/schema.sql)
