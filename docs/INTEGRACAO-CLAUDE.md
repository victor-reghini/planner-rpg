# Integração com o Claude

## O que o Claude consegue ler hoje (verificado em dezembro de 2026)

| Dado | Situação |
|---|---|
| Saúde (Apple Health, Health Connect) | Beta, só nos EUA, planos Pro/Max/Ultra ([iOS](https://support.claude.com/en/articles/11869619-using-claude-with-ios-apps), [Android](https://support.claude.com/en/articles/11869629-use-claude-with-android-apps)) |
| Tempo de tela | Não há acesso documentado no app do Claude |
| Finanças (Open Finance Brasil) | Não encontrei conector oficial; há servidores MCP comunitários baseados na Pluggy |
| Conector próprio (MCP remoto) | Suportado, inclusive no celular |

Conclusão: o planner não pode depender de o Claude puxar esses dados sozinho.

## Fase 1: copiar e colar (pronta)

1. O app gera um pedido.
2. Você envia ao Claude junto com prints (saúde, corrida, tempo de tela, extrato) ou a foto de um prato.
3. O Claude responde com JSON, que o app valida, mostra para conferência e importa.

O formato está em `src/domain/claudeImport.ts`. Reimportar o mesmo bloco não duplica dados.

## Fase 2: conector MCP

Uma Netlify Function em `/mcp`, adicionada no Claude como conector personalizado.

| Ferramenta | Faz |
|---|---|
| `listar_missoes` | missões de uma data |
| `concluir_missao` | marca como feita |
| `criar_tarefa` | cadastra tarefa ou hábito |
| `registrar_metricas` | sono, passos, treino, tela |
| `registrar_transacoes` | lançamentos financeiros |
| `resumo` | progresso da semana e dos objetivos |

Com ela, "manda o print para o Claude" já grava direto no planner.

**Segurança:** há dados financeiros e de saúde, então o conector precisa de OAuth, nunca de acesso anônimo.
O Firebase Auth sozinho não atua como servidor OAuth para terceiros. Decidir entre implementar um fluxo
OAuth mínimo nas funções (com login Firebase na tela de consentimento) ou usar um provedor pronto.

## Finanças

Opções, da mais simples à mais automática: print ou extrato pelo Claude; importar OFX/CSV no app;
Open Finance via Pluggy (verificar custo e termos antes).
