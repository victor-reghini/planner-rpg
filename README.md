# Planner RPG

No ar em https://planner-rpg.netlify.app (cada push na `main` gera um novo deploy).

Planner, habit tracker e life tracker gamificado. Suas tarefas e objetivos viram missões diárias,
ajustadas à sua agenda.

Módulos: treino, alimentação, corpo, biblioteca e finanças. Hábitos ligados a eles se concluem sozinhos.

## Rodar

```bash
npm install
npm run dev
```

```bash
npm test
```

```bash
npm run build
```

## Estado

Protótipo que roda só no navegador, com os dados no `localStorage`. O primeiro acesso mostra dados de exemplo.

- [Arquitetura e regras das missões](docs/ARQUITETURA.md)
- [Integração com o Claude](docs/INTEGRACAO-CLAUDE.md)
- [Roadmap](docs/ROADMAP.md)
- [Esquema do banco](db/schema.sql)
