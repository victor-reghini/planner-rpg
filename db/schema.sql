-- A API atual guarda um documento por usuário na tabela app_state (ver server/state.ts),
-- criada sozinha. O que segue é o desenho normalizado para as próximas etapas.
-- Esquema proposto para o Neon (Postgres). Ainda não é usado pelo protótipo.
-- Espelha src/domain/types.ts. Toda tabela é filtrada por user_id nas funções do servidor.

create table users (
  id           text primary key,              -- uid do Firebase Auth
  name         text not null default 'Herói',
  wake         time not null default '07:00',
  sleep        time not null default '23:00',
  monthly_budget_cents integer not null default 300000,
  screen_limit_minutes integer not null default 180,
  monthly_income_cents bigint not null default 0,
  monthly_savings_cents bigint not null default 0,
  emergency_reserve_cents bigint not null default 0,
  height_cm    smallint,
  birth_year   smallint,
  sex          text check (sex in ('f', 'm')),
  activity     numeric(4,3) not null default 1.375,
  objective    text not null default 'manter' check (objective in ('perder', 'manter', 'ganhar')),
  water_target_ml integer not null default 2000,
  category_budgets jsonb not null default '{}',
  timezone     text not null default 'America/Sao_Paulo',
  created_at   timestamptz not null default now()
);

create type area as enum ('estudos', 'profissional', 'financas', 'fisico', 'lazer', 'saude');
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
  metric       text check (metric in ('tarefas', 'manual', 'peso', 'gordura', 'cintura', 'treinos', 'km', 'livros')),
  start_value  numeric,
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
  link         jsonb,                       -- hábito medido por um módulo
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
  auto         boolean not null default false,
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
  water_ml         integer,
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

-- Módulos

create table workouts (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  date date not null,
  modality text not null,
  title text not null,
  minutes integer not null,
  distance_km numeric,
  exercises jsonb,
  notes text
);

create table routines (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  name text not null,
  modality text not null,
  notes text,
  exercises jsonb not null
);

create table sessions (
  user_id      text not null references users(id) on delete cascade,
  data jsonb not null,
  primary key (user_id)
);

create table foods (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  name text not null,
  kcal numeric not null,
  protein numeric not null,
  carbs numeric not null,
  fat numeric not null
);

create table meals (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  date date not null,
  meal text not null,
  name text not null,
  grams numeric not null,
  kcal numeric not null,
  protein numeric not null,
  carbs numeric not null,
  fat numeric not null
);

create table body_measures (
  user_id      text not null references users(id) on delete cascade,
  date date not null,
  weight numeric,
  body_fat numeric,
  neck numeric,
  chest numeric,
  waist numeric,
  hip numeric,
  arm numeric,
  thigh numeric,
  primary key (user_id, date)
);

create table books (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  title text not null,
  author text not null default '',
  pages integer not null check (pages > 0),
  page integer not null default 0,
  status text not null,
  rating smallint check (rating between 1 and 5),
  review text,
  started_at date,
  finished_at date
);

create table readings (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  book_id text not null references books(id) on delete cascade,
  date date not null,
  pages integer not null,
  minutes integer not null
);

create table subscriptions (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  name text not null,
  amount_cents bigint not null,
  cycle text not null,
  day smallint not null,
  month smallint,
  category text not null,
  active boolean not null default true
);

create table bills (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  name text not null,
  amount_cents bigint not null,
  day smallint not null,
  category text not null,
  only_month text
);

create table cards (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  name text not null,
  limit_cents bigint not null,
  closing_day smallint not null,
  due_day smallint not null
);

create table card_purchases (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  card_id text not null references cards(id) on delete cascade,
  date date not null,
  amount_cents bigint not null,
  installments smallint not null,
  description text not null,
  category text not null
);

create table payments (
  user_id      text not null references users(id) on delete cascade,
  key text not null,
  tx_id text not null references transactions(id) on delete cascade,
  primary key (user_id, key)
);

create table wishes (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  title text not null,
  price_cents bigint not null,
  installments smallint not null,
  necessity smallint not null check (necessity between 1 and 5),
  category text not null,
  created_at date not null
);

create table checkins (
  user_id      text not null references users(id) on delete cascade,
  date date not null,
  energy smallint check (energy between 1 and 5),
  mood smallint check (mood between 1 and 5),
  note text,
  primary key (user_id, date)
);

create table focus_sessions (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  date date not null,
  minutes integer not null
);

create table timers (
  user_id      text not null references users(id) on delete cascade,
  started_at timestamptz not null,
  minutes integer not null,
  primary key (user_id)
);

create table debts (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  name text not null,
  balance_cents bigint not null,
  monthly_cents bigint not null,
  rate numeric not null default 0,
  day smallint not null
);

create table challenges (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  title text not null,
  days integer not null,
  start date not null,
  task_ids text[] not null
);

create table shopping_items (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  name text not null,
  done boolean not null default false
);
