# Arquitetura

## Hoje

Aplicação React + TypeScript (Vite). Funciona inteira no navegador (`localStorage`) e, quando
[configurada](NUVEM.md), entra com Google e sincroniza com o Postgres por uma Netlify Function.

```
src/domain/          regras puras e testadas (missões, XP, .ics, importação do Claude)
src/store/           cópia local dos dados
src/cloud/           login e sincronização
src/ui/              telas
server/              API: confere o token e grava o documento e as tabelas do usuário
netlify/functions/   ponto de entrada da API
db/                  tabelas em uso e proposta para os próximos módulos
```

## Alvo

```
PWA (Netlify) ──login──▶ Firebase Auth
      │ ID token
      ▼
Netlify Functions /api/* ──▶ Neon (Postgres)
      ▲
Netlify Function /mcp ◀── Claude (conector personalizado)
```

- O navegador nunca fala direto com o banco. As funções validam o ID token do Firebase e filtram tudo por `user_id`.
- `src/domain` não depende do navegador, então o servidor reaproveita o mesmo motor de missões.
- Arquivos (comprovantes, fotos): só quando houver necessidade. O Cloud Storage for Firebase exige o plano
  Blaze (pago por uso); o Netlify Blobs é a alternativa.

## Como o motor de missões decide

1. Soma o tempo ocupado na agenda entre a hora de acordar e a de dormir.
2. Classifica o dia e define o limite:

   | Dia | Agenda | Missões | Minutos |
   |---|---|---|---|
   | leve | menos de 4h | até 6 | até 270 |
   | normal | 4h a 7h | até 4 | até 180 |
   | corrido | 7h ou mais | até 2 | até 60 |

   Entram os compromissos do app e os do Google Agenda conectado. Menos de 6h de sono ou energia 1 ou 2 baixa um nível.
3. Pontua cada tarefa devida por prioridade, prazo, meta semanal, atraso do objetivo e área esquecida há 3 dias.
4. Encaixa as melhores nos horários livres. O que não cabe aparece em "Ficaram para depois".

O plano é calculado a partir do histórico até a véspera, então concluir uma missão não reordena o dia.

Hábitos ligados a um módulo (água, proteína, refeições, sono, gastos, medidas) ficam em "Hábitos do dia":
não ocupam horário nem contam no limite. Treino e leitura continuam sendo missões com horário.

## Hábitos ligados aos módulos

Uma tarefa pode ter `link: { kind, target }`. Quando o registro do módulo atinge a meta, a missão é concluída
sozinha (`src/domain/habits.ts`); se o registro for apagado, a conclusão sai junto. Vale para os últimos 7 dias.

## "Posso comprar isso?"

Regras fixas em `src/domain/finance.ts`. A parcela é comparada com o dinheiro livre do mês
(renda − gasto − a pagar − poupança), com um teto por necessidade: 10%, 20%, 35%, 60% e 90%.
Pioram o resultado: parcela que não cabe nos meses seguintes, orçamento de categoria estourado,
preço acima de metade da renda (para itens até "útil"), reserva menor que 3 meses de contas e
desejo caro (espere 72 horas).

## Limitações conhecidas

- Sem mesclagem item a item: se dois aparelhos mudarem ao mesmo tempo, você escolhe qual manter.
- A cópia local usa o `localStorage`: cabem cerca de 22 mil lançamentos por aparelho.
- A agenda é importada por arquivo `.ics`, sem atualização automática. Repetições mensais e anuais
  entram só na primeira data, e horários com fuso diferente do aparelho não são convertidos (exceto UTC).
- Sem uso offline (ainda não há service worker).
- O plano não considera a hora atual: uma missão pode aparecer num horário que já passou.
- Compras no cartão entram no orçamento da categoria "cartão" quando a fatura é paga, não na categoria da compra.
- Não há saldo de conta bancária: o "livre no mês" parte da renda informada.
- Alimentos e metas nutricionais são estimativas; a base tem cerca de 50 itens.
- Na biblioteca não há busca de livros online nem capas reais.

## Extrato bancário

`domain/statement.ts` lê OFX e CSV no aparelho; o arquivo não é enviado a lugar nenhum, só os
lançamentos importados entram no documento. `domain/ledger.ts` faz a conciliação:

- cada linha ganha um identificador curto (banco, data e valor), que impede importar duas vezes;
- um lançamento manual de mesmo valor, até 3 dias de distância, é confirmado em vez de duplicado;
- uma saída de valor igual ao de uma conta em aberto, até 5 dias do vencimento, pode dar baixa nela;
- o saldo é o informado num dia, mais os lançamentos posteriores da conta.

## Armazenamento

No app, os dados continuam num objeto só, e as regras de `domain/` trabalham sobre ele. Na nuvem:

- contas, cartões, lançamentos, compras e pagamentos são linhas em tabelas `fin_*` (`db/schema.sql`);
- o restante continua num documento em `app_state` (até 1,5 MB), a separar módulo a módulo;
- `cloud/httpApi.ts` guarda um resumo de cada linha que o servidor tem e envia só o que mudou, em
  partes quando é muita coisa;
- a gravação é uma instrução SQL só: avança a revisão e altera as linhas, ou não faz nada;
- as linhas são baixadas em páginas, e só quando a revisão da nuvem mudou;
- a coluna `batch` marca a origem de cargas feitas direto no banco; o app não a altera.

Quem grava direto no banco precisa avançar `app_state.revision`, senão os aparelhos não percebem.

No PDF (hoje só o do Bradesco), `domain/pdfStatement.ts` junta a linha de documento, valor e saldo ao
histórico acima e abaixo dela, e compara cada saldo impresso com o anterior mais o valor.

### Fatura do cartão

`domain/invoice.ts` usa o mesmo leitor. O sinal das compras é o da maioria das linhas (cada banco usa
um) e o pagamento da fatura anterior é descartado. A fatura é a que você escolhe na prévia, não a data
da linha. "Parcela 2/5" cria uma compra com as 4 parcelas restantes, reconhecida nas faturas
seguintes. Quando há um pagamento de valor exato no extrato, a fatura recebe baixa, e o relatório
divide esse pagamento pelas categorias das compras, no mês em que foi pago.

No PDF, o `pdf.js` (carregado só quando preciso) abre o arquivo no navegador, inclusive com senha, e
`domain/pdfInvoice.ts` procura em cada linha data, descrição e valor. Cada banco monta a fatura de um
jeito, então a regra é genérica: a prévia compara a soma com o total impresso, e OFX ou CSV continuam
sendo mais confiáveis. PDF que é só imagem (escaneado) não é lido.
