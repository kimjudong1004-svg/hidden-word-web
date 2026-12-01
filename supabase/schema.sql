-- Supabase SQL Editor에서 전체 내용을 실행하세요.
create table if not exists public.games (
  room_code text primary key,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.games enable row level security;

-- 참가자/프로젝터는 게임 상태를 읽기만 할 수 있습니다.
drop policy if exists "Public can read game state" on public.games;
create policy "Public can read game state"
  on public.games for select
  to anon, authenticated
  using (true);

-- 브라우저 클라이언트의 INSERT/UPDATE/DELETE 정책은 만들지 않습니다.
-- 쓰기는 서버 API에서만 service_role key로 수행합니다.

do $$
begin
  alter publication supabase_realtime add table public.games;
exception when duplicate_object then null;
when undefined_object then null;
end $$;


-- 프로젝터/공개 화면용 데이터. 정답은 공개하기 전까지 빈 문자열로만 전달됩니다.
create table if not exists public.game_public (
  room_code text primary key,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.game_public enable row level security;
drop policy if exists "Public can read projection state" on public.game_public;
create policy "Public can read projection state"
  on public.game_public for select
  to anon, authenticated
  using (true);

do $$
begin
  alter publication supabase_realtime add table public.game_public;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
