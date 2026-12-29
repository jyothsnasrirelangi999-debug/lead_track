-- ============================================================================
-- LeadTrack — Fictional Sample Seed Data (Supabase PostgreSQL)
-- Run AFTER 0001_initial_schema.sql and 0002_rls_policies.sql
-- ============================================================================

insert into public.lead_stages (name, category, sort_order, is_active) values
  ('New', 'open', 1, true),
  ('Contacted', 'open', 2, true),
  ('Met', 'open', 3, true),
  ('Canvassing', 'open', 4, true),
  ('DO Meeting', 'open', 5, true),
  ('Proposal Submitted', 'open', 6, true),
  ('Policy Issued', 'won', 7, true),
  ('Lost', 'lost', 8, true)
on conflict (name) do nothing;

insert into public.products (name, category, description, sort_order, is_active) values
  ('Secure Endowment Plan', 'Savings', 'Guaranteed maturity savings with life cover', 1, true),
  ('Pure Term Shield', 'Protection', 'High-cover pure term protection plan', 2, true),
  ('Child Education Future', 'Child Plan', 'Milestone payouts for higher education', 3, true),
  ('Golden Annuity Pension', 'Retirement', 'Lifelong pension and retirement corpus', 4, true),
  ('Flexi Money Back 20', 'Savings', 'Periodic survival payouts every 5 years', 5, true)
on conflict (name) do nothing;

insert into public.lead_sources (name, sort_order, is_active) values
  ('Referral', 1, true),
  ('Cold Call', 2, true),
  ('Walk-in', 3, true),
  ('Social Media', 4, true),
  ('Existing Client', 5, true)
on conflict (name) do nothing;

-- Fictional Development Officers
insert into public.development_officers (code, name, email, zone, mobile, is_active) values
  ('DO-A', 'Rajesh Kulkarni', 'do.a@leadtrack.demo', 'Hyderabad Central', '9000010001', true),
  ('DO-B', 'Meenakshi Iyer', 'do.b@leadtrack.demo', 'Bengaluru South', '9000010002', true)
on conflict (code) do nothing;

-- Fictional Agents (2 under DO-A, 1 under DO-B)
insert into public.agents (do_id, code, name, email, mobile, area, is_active)
select id, 'AG-A1', 'Priya Nair', 'agent.a1@leadtrack.demo', '9000020001', 'Madhapur', true
from public.development_officers where code = 'DO-A'
on conflict (code) do nothing;

insert into public.agents (do_id, code, name, email, mobile, area, is_active)
select id, 'AG-A2', 'Vikram Deshmukh', 'agent.a2@leadtrack.demo', '9000020002', 'Gachibowli', true
from public.development_officers where code = 'DO-A'
on conflict (code) do nothing;

insert into public.agents (do_id, code, name, email, mobile, area, is_active)
select id, 'AG-B1', 'Suresh Menon', 'agent.b1@leadtrack.demo', '9000020003', 'Jayanagar', true
from public.development_officers where code = 'DO-B'
on conflict (code) do nothing;
