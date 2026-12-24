# Changelog

Histórico de versões do Planner RPG, no formato de [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/),
com [versionamento semântico](https://semver.org/lang/pt-BR/). As versões 0.1.0 a 0.3.0 foram numeradas
depois, a partir dos commits.

## [0.14.0] - 2026-12-24

### Adicionado
- "Ajustar cartão": apelido, limite, fechamento e vencimento; cartão sem limite informado é aceito.

### Problema conhecido
- Fatura com antecipação de parcelas faz o app continuar prevendo as parcelas já pagas.

## [0.13.0] - 2026-12-24

### Alterado
- Cada módulo tem o próprio menu (Finanças, Treino, Alimentação, Corpo e Biblioteca); a tela Vida saiu.
- No celular, a barra de menus rola para os lados.
- Tempo de tela passou para Corpo, e o resumo de estudo e trabalho para Herói.

## [0.12.1] - 2026-12-24

### Adicionado
- CSV do Banco do Brasil: o saldo do arquivo é aproveitado quando fecha com os lançamentos.
- Rende Fácil conta como transferência; pagamento da fatura e crédito CDC ganham categoria própria.

### Corrigido
- Extrato aberto num mês vazio agora leva ao último mês com lançamentos, em vez de parecer que o histórico sumiu.

## [0.12.0] - 2026-12-24

### Adicionado
- Importação do **extrato em PDF do Bradesco**, com conferência do saldo linha a linha.
- Extrato em PDF também aceita senha.
- Aplicação e resgate do Invest Fácil contam como transferência, e empréstimo vira categoria.

## [0.11.0] - 2026-12-24

### Mudou
- **Finanças em tabelas** no Postgres: contas, cartões, lançamentos, compras e pagamentos são uma linha
  cada, em vez de irem dentro do documento do usuário. O app envia só o que mudou, e o histórico
  deixa de ter o limite de 1,5 MB.
- Os dados existentes passam para as tabelas no primeiro acesso, com cópia do documento original.
- Ao voltar para o app, o histórico só é baixado de novo se a nuvem mudou.

### Corrigido
- Um aparelho que perdeu a cópia local não envia mais os dados de exemplo por cima dos da conta.
- Se o navegador não consegue gravar a cópia local, o app não a trata como sincronizada.

Quem estiver com o app aberto precisa recarregar a página.

## [0.10.2] - 2026-12-24

### Corrigido
- Fatura em PDF do **Inter** não era reconhecida: data por extenso abreviada, coluna de beneficiário e
  crédito marcado com "+". As compras são conferidas com as despesas do mês impressas, e o app avisa
  quando parte já foi paga antecipadamente.
- Fatura em PDF só com pagamentos não vira compra.
- Multa e rotativo caem em **taxas**.

## [0.10.1] - 2026-12-24

### Corrigido
- Fatura em PDF com resumo, limites e encargos: só a lista de lançamentos vira compra (testado com o
  Ourocard), o vencimento é reconhecido e as seções (Restaurantes, Supermercados…) viram categoria.
- Parcela cujo valor muda em alguns centavos de uma fatura para outra não é mais lançada em dobro.
- A falha ao abrir um PDF mostra o motivo.

## [0.10.0] - 2026-12-24

### Adicionado
- Importação da **fatura em PDF**, inclusive com senha. O arquivo é aberto no aparelho; a senha não é
  enviada nem gravada, só lembrada enquanto o app está aberto.
- Conferência da soma dos itens com o total impresso na fatura.

## [0.9.1] - 2026-12-24

### Adicionado
- Extrato da Caixa em TXT (data `AAAAMMDD` e coluna de débito ou crédito).
- A categoria que o CSV de fatura do Nubank traz é aproveitada.
- IOF, juros e tarifas caem em **taxas**.

### Corrigido
- Faturas de meses passados importadas como histórico não contam mais no limite do cartão.

## [0.9.0] - 2026-12-24

### Adicionado
- Importação da **fatura do cartão** (OFX ou CSV) na aba Cartão, com parcelas projetadas nas próximas
  faturas, sem repetir o que já é conhecido e marcando assinaturas cobradas no cartão.
- Edição de compras do cartão e faturas anteriores na tela.

### Alterado
- O pagamento de uma fatura é aberto nas categorias das compras, no relatório e no orçamento.

### Corrigido
- Abas de Finanças coladas em telas estreitas.

## [0.8.0] - 2026-12-24

### Adicionado
- Importação de extrato de conta em **OFX** e **CSV**, com prévia, categorias automáticas, sem repetir
  linhas já importadas, aproveitando lançamentos feitos à mão e dando baixa em contas a pagar.
- **Contas bancárias** com saldo, informado pelo banco (OFX) ou por você.
- Aba **Relatório**: entradas, saídas e saldo do mês, últimos 6 meses e gastos por categoria.
- Edição de lançamentos e extrato navegável por mês.

### Alterado
- A categoria **transferência** (aplicações e resgates) não conta como gasto nem renda.

## [0.7.0] - 2026-12-24

### Adicionado
- Missões no Google Agenda: o botão **Enviar missões para a agenda** cria a agenda separada
  **Planner RPG** e mantém nela as missões com horário dos próximos 7 dias, marcando as concluídas.
- **Parar de enviar** e **Desconectar** apagam essa agenda.

### Corrigido
- Plural de "1 missão prevista" na tela Agenda.

## [0.6.0] - 2026-12-24

### Adicionado
- Botão **Conectar Google Agenda**: autorização na tela do Google, com permissão de leitura e escrita
  (eventos, agenda própria do app e lista de agendas). A escrita ainda não é usada.
- Escolha de quais agendas entram no planejamento. A conexão vale para todos os aparelhos.
- Token de acesso cifrado no banco (`google_account`) e função `/api/google/*`.

### Removido
- Conexão pelo endereço secreto iCal e a função `/api/calendar`, introduzidas na 0.5.0.

## [0.5.0] - 2026-12-24

### Adicionado
- Sincronização automática com o Google Agenda pelo endereço secreto no formato iCal (só leitura),
  com várias agendas, repetições e exceções. Os compromissos entram no cálculo da carga do dia.
- Função `/api/calendar`, que exige login e só lê endereços iCal do Google.

### Corrigido
- Um campo novo nos dados podia causar um falso conflito de sincronização em aparelho desatualizado.

## [0.4.0] - 2026-12-24

### Adicionado
- App publicado em https://planner-rpg.netlify.app, com deploy automático a partir da `main`.
- Login com Google (Firebase Authentication).
- Sincronização entre aparelhos com Postgres (Neon) por Netlify Function, com controle de revisão,
  uso sem rede e escolha do que manter em caso de conflito.
- Lista de e-mails liberados para usar a nuvem (`ALLOWED_EMAILS`).
- Documentação de configuração (`docs/NUVEM.md`), README revisado e este changelog.

### Alterado
- Abas abertas no mesmo navegador passam a acompanhar as mudanças umas das outras.

### Corrigido
- Build bloqueado pela varredura de segredos da Netlify: a configuração pública do Firebase foi liberada.

## [0.3.0] - 2026-12-23

### Adicionado
- Painel do dia com saudação, anel de progresso e faixa da semana.
- Campo rápido para criar água, sono, gasto, compromisso ou tarefa a partir de uma frase.
- Copo d'água, cronômetro de foco e registro de energia, humor e uma linha do dia.
- Visão do ano e equilíbrio entre áreas.
- Aba de dívidas e valor que dá para gastar por dia.
- Desafios de vários dias e lista de compras.

### Alterado
- Energia 1 ou 2 deixa o dia mais leve.

## [0.2.0] - 2026-12-23

### Adicionado
- Módulos de treino, alimentação, corpo, biblioteca e finanças.
- "Posso comprar?", assinaturas, faturas e vencimentos.
- Gráfico radar dos atributos.
- Hábitos ligados aos módulos e planos prontos.

## [0.1.0] - 2026-12-23

### Adicionado
- Primeiro protótipo: tarefas, objetivos e missões diárias ajustadas à carga do dia.
- Agenda manual e importação de `.ics`.
- Áreas da vida, XP, moedas, sequência, conquistas e loja de recompensas.
- Importação de dados por meio do Claude (copiar e colar).
- Backup manual e proposta de esquema do banco.
