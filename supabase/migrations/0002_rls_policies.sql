-- ============================================================================
-- LeadTrack — Row Level Security (RLS) Policies
-- Enforces strict Master Admin / DO Team / Agent isolation at the DB level
-- Deactivated users lose ALL access immediately
-- ============================================================================

create or replace function public.current_profile()
returns public.profiles language sql security definer stable as $$
  select * from public.profiles where id = auth.uid() and is_active = true;
$$;

create or replace function public.is_master_admin()
returns boolean language sql security definer stable as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'master_admin' and is_active = true
  );
$$;

create or replace function public.my_do_id()
returns uuid language sql security definer stable as $$
  select id from public.development_officers
  where profile_id = auth.uid() and is_active = true
  limit 1;
$$;

create or replace function public.my_agent_id()
returns uuid language sql security definer stable as $$
  select id from public.agents
  where profile_id = auth.uid() and is_active = true
  limit 1;
$$;

-- Enable RLS on all 14 tables
alter table public.profiles enable row level security;
alter table public.development_officers enable row level security;
alter table public.agents enable row level security;
alter table public.products enable row level security;
alter table public.lead_sources enable row level security;
alter table public.lead_stages enable row level security;
alter table public.leads enable row level security;
alter table public.lead_stage_history enable row level security;
alter table public.lead_notes enable row level security;
alter table public.agent_visits enable row level security;
alter table public.follow_ups enable row level security;
alter table public.meeting_requests enable row level security;
alter table public.monthly_targets enable row level security;
alter table public.audit_logs enable row level security;

-- profiles
create policy "profiles_select" on public.profiles for select using (
  public.is_master_admin() or id = auth.uid()
);
create policy "profiles_update_admin" on public.profiles for update using (
  public.is_master_admin()
);

-- development_officers
create policy "do_select" on public.development_officers for select using (
  public.is_master_admin()
  or id = public.my_do_id()
  or id = (select do_id from public.agents where id = public.my_agent_id())
);
create policy "do_write_admin" on public.development_officers for all using (
  public.is_master_admin()
);

-- agents
create policy "agents_select" on public.agents for select using (
  public.is_master_admin()
  or do_id = public.my_do_id()
  or id = public.my_agent_id()
);
create policy "agents_insert" on public.agents for insert with check (
  public.is_master_admin() or do_id = public.my_do_id()
);
create policy "agents_update" on public.agents for update using (
  public.is_master_admin() or do_id = public.my_do_id()
) with check (
  public.is_master_admin() or do_id = public.my_do_id()
);

-- Catalog tables (read for active org members; write strictly Master Admin)
create policy "products_read" on public.products for select using (public.current_profile() is not null);
create policy "products_admin" on public.products for all using (public.is_master_admin()) with check (public.is_master_admin());

create policy "sources_read" on public.lead_sources for select using (public.current_profile() is not null);
create policy "sources_admin" on public.lead_sources for all using (public.is_master_admin()) with check (public.is_master_admin());

create policy "stages_read" on public.lead_stages for select using (public.current_profile() is not null);
create policy "stages_admin" on public.lead_stages for all using (public.is_master_admin()) with check (public.is_master_admin());

-- leads (strict isolation: DO-A cannot read DO-B; Agent A1 cannot read A2 or B1)
create policy "leads_select" on public.leads for select using (
  public.is_master_admin()
  or do_id = public.my_do_id()
  or assigned_agent_id = public.my_agent_id()
);
create policy "leads_insert" on public.leads for insert with check (
  created_by = auth.uid()
  and (
    public.is_master_admin()
    or do_id = public.my_do_id()
    or assigned_agent_id = public.my_agent_id()
  )
);
create policy "leads_update" on public.leads for update using (
  public.is_master_admin()
  or do_id = public.my_do_id()
  or assigned_agent_id = public.my_agent_id()
) with check (
  public.is_master_admin()
  or do_id = public.my_do_id()
  or (
    assigned_agent_id = public.my_agent_id()
    and do_id = (select do_id from public.agents where id = public.my_agent_id())
  )
);

-- lead_stage_history (append-only, changed_by cannot be spoofed)
create policy "lsh_select" on public.lead_stage_history for select using (
  exists (select 1 from public.leads l where l.id = lead_id)
);
create policy "lsh_insert" on public.lead_stage_history for insert with check (
  changed_by = auth.uid()
  and exists (select 1 from public.leads l where l.id = lead_id)
);

-- lead_notes (append-only, author_id cannot be spoofed)
create policy "notes_select" on public.lead_notes for select using (
  exists (select 1 from public.leads l where l.id = lead_id)
);
create policy "notes_insert" on public.lead_notes for insert with check (
  author_id = auth.uid()
  and exists (select 1 from public.leads l where l.id = lead_id)
);

-- agent_visits (created_by cannot be spoofed)
create policy "visits_select" on public.agent_visits for select using (
  public.is_master_admin() or do_id = public.my_do_id() or agent_id = public.my_agent_id()
);
create policy "visits_insert" on public.agent_visits for insert with check (
  created_by = auth.uid()
  and (public.is_master_admin() or do_id = public.my_do_id() or agent_id = public.my_agent_id())
);

-- follow_ups (created_by cannot be spoofed; WITH CHECK prevents cross-DO reassignment)
create policy "fu_select" on public.follow_ups for select using (
  public.is_master_admin() or do_id = public.my_do_id() or agent_id = public.my_agent_id()
);
create policy "fu_insert" on public.follow_ups for insert with check (
  created_by = auth.uid()
  and (public.is_master_admin() or do_id = public.my_do_id() or agent_id = public.my_agent_id())
);
create policy "fu_update" on public.follow_ups for update using (
  public.is_master_admin() or do_id = public.my_do_id() or agent_id = public.my_agent_id()
) with check (
  public.is_master_admin() or do_id = public.my_do_id() or agent_id = public.my_agent_id()
);

-- meeting_requests (visible only to requester, chosen DO recipient, or Master Admin)
create policy "meetings_select" on public.meeting_requests for select using (
  public.is_master_admin()
  or (recipient_role = 'do' and do_id = public.my_do_id())
  or agent_id = public.my_agent_id()
);
create policy "meetings_insert" on public.meeting_requests for insert with check (
  public.is_master_admin()
  or (
    agent_id = public.my_agent_id()
    and do_id = (select do_id from public.agents where id = public.my_agent_id())
    and status = 'pending'
  )
);
create policy "meetings_update" on public.meeting_requests for update using (
  public.is_master_admin()
  or (
    recipient_role = 'do'
    and do_id = public.my_do_id()
    and status in ('pending', 'accepted', 'rescheduled')
  )
) with check (
  public.is_master_admin()
  or (recipient_role = 'do' and do_id = public.my_do_id())
);

-- monthly_targets (set_by cannot be spoofed; WITH CHECK enforces team boundary)
create policy "targets_select" on public.monthly_targets for select using (
  public.is_master_admin() or do_id = public.my_do_id() or agent_id = public.my_agent_id()
);
create policy "targets_write" on public.monthly_targets for all using (
  public.is_master_admin() or do_id = public.my_do_id()
) with check (
  set_by = auth.uid()
  and (public.is_master_admin() or do_id = public.my_do_id())
);

-- audit_logs (immutable append-only, actor_id cannot be spoofed)
create policy "audit_select" on public.audit_logs for select using (
  public.is_master_admin() or do_id = public.my_do_id()
);
create policy "audit_insert" on public.audit_logs for insert with check (
  public.current_profile() is not null and actor_id = auth.uid()
);
