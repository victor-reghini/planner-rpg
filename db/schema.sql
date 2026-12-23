-- Esquema proposto para o Neon (Postgres). Ainda não é usado pelo protótipo.
-- Espelha src/domain/types.ts. Toda tabela é filtrada por user_id nas funções do servidor.

create table users (
  id           text primary key,              -- uid do Firebase Auth
  name         text not null default 'Herói',
  wake         time not null default '07:00',
  sleep        time not null default '23:00',
  monthly_budget_cents integer not null default 300000,
  screen_limit_minutes integer not null default 180,
  timezone     text not null default 'America/Sao_Paulo',
  created_at   timestamptz not null default now()
);

create type area as enum ('estudos', 'profissional', 'financas', 'fisico', 'lazer');
create type difficulty as enum ('facil', 'media', 'dificil');
create type period as enum ('manha', 'tarde', 'noite', 'qualquer');

create table goals (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  title        text not null,
  area         area not null,
  target       numeric not null check (target > 0),
  unit         text not null,
  deadline     date not null,
  counts_tasks boolean not null default true,
  current      numeric not null default 0,
  created_at   date not null default current_date,
  unique (user_id, id)
);

create table tasks (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  goal_id      text,
  title        text not null,
  area         area not null,
  minutes      integer not null check (minutes > 0),
  difficulty   difficulty not null,
  priority     smallint not null check (priority between 1 and 3),
  recurrence   jsonb not null,
  period       period not null default 'qualquer',
  fixed_time   time,
  created_at   date not null default current_date,
  archived_at  timestamptz,
  -- o objetivo precisa ser do mesmo usuário
  foreign key (user_id, goal_id) references goals(user_id, id) on delete set null (goal_id)
);

-- task_id sem chave estrangeira: o histórico e o XP sobrevivem à exclusão da tarefa.
create table completions (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  task_id      text not null,
  title        text not null,
  area         area not null,
  date         date not null,
  minutes      integer not null,
  xp           integer not null,
  coins        integer not null,
  unique (user_id, task_id, date)
);
create index on completions (user_id, date);

create table events (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  title        text not null,
  date         date not null,
  start_time   time not null,
  end_time     time not null,
  all_day      boolean not null default false,
  weekdays     smallint[],
  source       text not null check (source in ('manual', 'ics', 'google'))
);
create index on events (user_id, date);

create table metrics (
  user_id          text not null references users(id) on delete cascade,
  date             date not null,
  sleep_hours      numeric(4,2),
  steps            integer,
  workout_minutes  integer,
  screen_minutes   integer,
  primary key (user_id, date)
);

create table transactions (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  date         date not null,
  amount_cents bigint not null,               -- negativo = despesa
  category     text not null,
  description  text not null default ''
);
create index on transactions (user_id, date);

create table rewards (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  title        text not null,
  cost         integer not null check (cost > 0)
);

create table purchases (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  title        text not null,
  cost         integer not null,
  date         date not null
);
