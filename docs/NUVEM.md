# Login e banco de dados

Sem configuração, o app funciona só no navegador. Com os passos abaixo, ganha login com Google e
sincronização entre aparelhos.

## 1. Firebase (login)

1. Em https://console.firebase.google.com, crie um projeto (o Google Analytics pode ficar desligado).
2. **Authentication → Começar → Método de login → Google**: ative e escolha o e-mail de suporte.
3. **Authentication → Configurações → Domínios autorizados**: adicione `planner-rpg.netlify.app`.
4. **Configurações do projeto → Geral → Seus apps → Web (`</>`)**: registre o app e copie
   `apiKey` e `projectId`. Esses dois valores são públicos: vão no código que o navegador baixa.

## 2. Neon (banco)

1. Em https://neon.com, crie um projeto Postgres (região AWS US East, Ohio, perto das Functions).
2. Em **Connect**, copie a connection string. **Ela é secreta:** não cole em chat nem no repositório.

A tabela é criada sozinha no primeiro acesso.

## 3. Variáveis no Netlify

Em **Project configuration → Environment variables**:

| Variável | Valor |
|---|---|
| `VITE_FIREBASE_API_KEY` | `apiKey` do Firebase |
| `VITE_FIREBASE_PROJECT_ID` | `projectId` do Firebase |
| `DATABASE_URL` | connection string do Neon (marque como secreta) |
| `ALLOWED_EMAILS` | e-mails que podem usar a nuvem, separados por vírgula (`*` libera qualquer conta) |

Depois, faça um novo deploy (**Deploys → Trigger deploy**) para as variáveis valerem.

## 4. Google Agenda

No https://console.cloud.google.com, com o projeto `planner-rpg` selecionado:

1. **APIs e serviços → Biblioteca → Google Calendar API → Ativar**.
2. **Google Auth Platform → Público-alvo**: o status precisa ser **Em produção**. Em **Teste**, o acesso
   vence a cada 7 dias.
3. **Google Auth Platform → Clientes → Web client (auto created by Google Service)**: em
   **URIs de redirecionamento autorizados**, adicione
   `https://planner-rpg.netlify.app/api/google/callback`. Copie o **ID do cliente** e o
   **secret** (se não aparecer, crie um novo).
4. Na Netlify, crie `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` e faça um novo deploy.

O app pede `calendar.events`, `calendar.app.created` e `calendar.calendarlist.readonly`. Sem verificação
do Google, a tela de permissão mostra um aviso (**Avançado → continuar**). A agenda conectada precisa
ser da mesma conta Google usada no login. Trocar o secret exige conectar de novo.

### Missões na agenda

O aparelho calcula o plano e envia os próximos 7 dias para `/api/google/missions`, que ajusta a agenda
**Planner RPG** (cria, atualiza e apaga só os eventos marcados pelo app). O id de cada evento vem do
usuário, da tarefa e do dia, então reenviar não duplica. O envio só acontece com o app aberto, os dados
em dia com a nuvem e a agenda lida. Os eventos entram como "livre" e sem lembretes. Dias que já passaram
ficam como histórico.

## Como funciona

- `netlify/functions/state.mts` expõe `GET` e `PUT /api/state`. Cada pedido leva o ID token do
  Firebase, conferido com as chaves públicas do Google.
- As finanças ficam em tabelas `fin_*`; o restante, num documento por usuário em `app_state`. Há um
  número de revisão: uma gravação baseada em revisão antiga é recusada. As tabelas são criadas sozinhas.
- O aparelho continua com a cópia local. Sem rede, as mudanças ficam ali e sobem depois.
- Se o aparelho e a nuvem mudaram ao mesmo tempo, o app pergunta qual manter. Ainda não há
  mesclagem item a item.
- Os dados de exemplo nunca são enviados.

## Rodar localmente

Crie `.env.local` com as duas variáveis `VITE_` e use `npx netlify dev`, com `DATABASE_URL` e
`ALLOWED_EMAILS` no ambiente.
