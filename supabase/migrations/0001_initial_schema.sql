-- ============================================================================
-- LeadTrack — Supabase PostgreSQL Initial Schema (All 14 Required Tables)
-- Timezone reporting convention: Asia/Kolkata (IST)
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. profiles (linked 1:1 to auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role text not null check (role in ('master_admin', 'do', 'agent')),
  mobile text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. development_officers
create table if not exists public.development_officers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete set null,
  code text not null unique,
  name text not null,
  email text not null unique,
  zone text,
  mobile text not null check (mobile ~ '^[0-9]{10}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. agents
create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles(id) on delete set null,
  do_id uuid not null references public.development_officers(id) on delete restrict,
  code text not null unique,
  name text not null,
  email text not null unique,
  mobile text not null check (mobile ~ '^[0-9]{10}$'),
  area text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. products
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text,
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. lead_sources
create table if not exists public.lead_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. lead_stages
create table if not exists public.lead_stages (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text not null check (category in ('open', 'won', 'lost')),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. leads
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  mobile text not null check (mobile ~ '^[6-9][0-9]{9}$'),
  area text not null,
  occupation text,
  source_id uuid not null references public.lead_sources(id) on delete restrict,
  product_id uuid not null references public.products(id) on delete restrict,
  expected_annual_premium numeric(14,2) not null default 0 check (expected_annual_premium >= 0),
  actual_annual_premium numeric(14,2) not null default 0 check (actual_annual_premium >= 0),
  stage_id uuid not null references public.lead_stages(id) on delete restrict,
  notes text,
  next_follow_up_date date,
  assigned_agent_id uuid not null references public.agents(id) on delete restrict,
  do_id uuid not null references public.development_officers(id) on delete restrict,
  created_by uuid not null references public.profiles(id) on delete restrict,
  idempotency_key text unique,
  issued_at timestamptz,
  ist_month_key char(7) not null default to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  -- Prevent duplicate mobile numbers within the SAME DO team
  constraint uq_leads_do_mobile unique (do_id, mobile)
);

-- 8. lead_stage_history (append-only)
create table if not exists public.lead_stage_history (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  from_stage_id uuid references public.lead_stages(id) on delete restrict,
  to_stage_id uuid not null references public.lead_stages(id) on delete restrict,
  changed_by uuid not null references public.profiles(id) on delete restrict,
  note text,
  created_at timestamptz not null default now()
);

-- 9. lead_notes
create table if not exists public.lead_notes (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete restrict,
  content text not null check (length(trim(content)) > 0),
  created_at timestamptz not null default now()
);

-- 10. agent_visits
create table if not exists public.agent_visits (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete restrict,
  do_id uuid not null references public.development_officers(id) on delete restrict,
  visit_date date not null,
  location text,
  summary text not null,
  outcome text,
  ist_month_key char(7) not null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

-- 11. follow_ups
create table if not exists public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete restrict,
  do_id uuid not null references public.development_officers(id) on delete restrict,
  scheduled_date date not null,
  scheduled_time time,
  purpose text not null,
  status text not null default 'pending' check (status in ('pending', 'completed', 'cancelled')),
  outcome text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 12. meeting_requests
create table if not exists public.meeting_requests (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete restrict,
  do_id uuid not null references public.development_officers(id) on delete restrict,
  recipient_role text not null check (recipient_role in ('do', 'master_admin')),
  recipient_id uuid references public.profiles(id) on delete set null,
  lead_id uuid references public.leads(id) on delete set null,
  meeting_date date not null,
  meeting_time time not null,
  rescheduled_date date,
  rescheduled_time time,
  purpose text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rescheduled', 'declined', 'completed')),
  decline_reason text,
  outcome text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_decline_reason check (status <> 'declined' or length(trim(coalesce(decline_reason, ''))) > 0)
);

-- 13. monthly_targets
create table if not exists public.monthly_targets (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agents(id) on delete cascade,
  do_id uuid not null references public.development_officers(id) on delete cascade,
  month_key char(7) not null check (month_key ~ '^[0-9]{4}-[0-9]{2}$'),
  leads_target integer not null default 0 check (leads_target >= 0),
  meetings_target integer not null default 0 check (meetings_target >= 0),
  policies_target integer not null default 0 check (policies_target >= 0),
  premium_target numeric(14,2) not null default 0 check (premium_target >= 0),
  set_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_agent_month unique (agent_id, month_key)
);

-- 14. audit_logs (immutable append-only)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role text not null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  do_id uuid references public.development_officers(id) on delete set null,
  summary text not null,
  details jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Performance Indexes
create index if not exists idx_agents_do_id on public.agents(do_id);
create index if not exists idx_leads_do_id on public.leads(do_id);
create index if not exists idx_leads_agent_id on public.leads(assigned_agent_id);
create index if not exists idx_leads_stage_id on public.leads(stage_id);
create index if not exists idx_leads_ist_month on public.leads(ist_month_key);
create index if not exists idx_leads_last_activity on public.leads(last_activity_at);
create index if not exists idx_stage_hist_lead_id on public.lead_stage_history(lead_id);
create index if not exists idx_notes_lead_id on public.lead_notes(lead_id);
create index if not exists idx_visits_agent_month on public.agent_visits(agent_id, ist_month_key);
create index if not exists idx_followups_agent_date on public.follow_ups(agent_id, scheduled_date);
create index if not exists idx_meetings_do_status on public.meeting_requests(do_id, status);
create index if not exists idx_audit_logs_do_created on public.audit_logs(do_id, created_at desc);

-- Block DO deactivation while active agents remain assigned
create or replace function public.prevent_do_deactivation_with_active_agents()
returns trigger language plpgsql as $$
begin
  if old.is_active = true and new.is_active = false then
    if exists (select 1 from public.agents where do_id = new.id and is_active = true) then
      raise exception 'Cannot deactivate Development Officer while active agents remain assigned.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_do_deactivation on public.development_officers;
create trigger trg_prevent_do_deactivation
  before update on public.development_officers
  for each row execute function public.prevent_do_deactivation_with_active_agents();

-- Update last_activity_at on notes, visits, and follow-ups
create or replace function public.touch_lead_activity()
returns trigger language plpgsql as $$
begin
  update public.leads
    set last_activity_at = now(), updated_at = now()
    where id = new.lead_id;
  return new;
end;
$$;

drop trigger if exists trg_note_touch_lead on public.lead_notes;
create trigger trg_note_touch_lead after insert on public.lead_notes
  for each row execute function public.touch_lead_activity();

drop trigger if exists trg_visit_touch_lead on public.agent_visits;
create trigger trg_visit_touch_lead after insert on public.agent_visits
  for each row execute function public.touch_lead_activity();

drop trigger if exists trg_fu_touch_lead on public.follow_ups;
create trigger trg_fu_touch_lead after insert or update on public.follow_ups
  for each row execute function public.touch_lead_activity();

-- Enforce that lead assigned_agent_id always belongs to lead do_id
create or replace function public.enforce_lead_agent_do_match()
returns trigger language plpgsql as $$
declare
  v_agent_do uuid;
  v_stage_cat text;
begin
  select do_id into v_agent_do from public.agents where id = new.assigned_agent_id;
  if v_agent_do is null or v_agent_do <> new.do_id then
    raise exception 'Assigned agent does not belong to the specified Development Officer team.';
  end if;
  select category into v_stage_cat from public.lead_stages where id = new.stage_id;
  if v_stage_cat is distinct from 'won' and new.actual_annual_premium <> 0 then
    raise exception 'Actual annual premium must be 0 unless lead stage category is won.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_lead_agent_do on public.leads;
create trigger trg_enforce_lead_agent_do
  before insert or update on public.leads
  for each row execute function public.enforce_lead_agent_do_match();

-- Enforce that monthly_targets agent_id belongs to do_id
create or replace function public.enforce_target_agent_do_match()
returns trigger language plpgsql as $$
declare
  v_agent_do uuid;
begin
  select do_id into v_agent_do from public.agents where id = new.agent_id;
  if v_agent_do is null or v_agent_do <> new.do_id then
    raise exception 'Target agent does not belong to the specified Development Officer team.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_target_agent_do on public.monthly_targets;
create trigger trg_enforce_target_agent_do
  before insert or update on public.monthly_targets
  for each row execute function public.enforce_target_agent_do_match();
