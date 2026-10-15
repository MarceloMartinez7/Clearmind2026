-- Apply once in Supabase SQL editor before enabling the live workspace.
-- Account roles and assignments are provisioned by a trusted administrator.
begin;
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('patient','child_patient','psychologist')),
  display_name text not null default 'Mi espacio'
);
alter table public.profiles add column if not exists display_name text not null default 'Mi espacio';
create table public.patient_assignments (
  psychologist_id uuid not null references public.profiles(id) on delete cascade,
  patient_id uuid not null references public.profiles(id) on delete cascade,
  primary key (psychologist_id,patient_id), check (psychologist_id <> patient_id)
);
create table public.emotional_entries (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.profiles(id) on delete cascade,
  emotion text not null check (emotion in ('happy','calm','sad','anxious','angry','tired')),
  intensity integer not null check (intensity between 1 and 5),
  context text not null check (char_length(context) between 1 and 100),
  note text not null default '' check (char_length(note) <= 2000),
  shared boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.clinical_notes (
  id uuid primary key default gen_random_uuid(),
  psychologist_id uuid not null references public.profiles(id) on delete cascade,
  patient_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 2 and 4000),
  created_at timestamptz not null default now()
);
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  psychologist_id uuid not null references public.profiles(id) on delete cascade,
  patient_id uuid not null references public.profiles(id) on delete cascade,
  starts_at timestamptz not null,
  duration integer not null check (duration in (30,45,50,60)),
  mode text not null check (mode in ('Presencial','Videollamada')),
  created_at timestamptz not null default now()
);
create index entries_patient_date on public.emotional_entries(patient_id,created_at desc);
create index assignments_patient on public.patient_assignments(patient_id);
create index appointments_psychologist_date on public.appointments(psychologist_id,starts_at);
create index notes_psychologist_patient on public.clinical_notes(psychologist_id,patient_id);

-- Narrow definer helpers avoid recursive profile policies.
create function public.cm_role() returns text language sql stable security definer set search_path = '' as $$ select role from public.profiles where id = auth.uid() $$;
create function public.cm_assigned(patient uuid) returns boolean language sql stable security definer set search_path = '' as $$ select exists(select 1 from public.patient_assignments where psychologist_id = auth.uid() and patient_id = patient) and public.cm_role() = 'psychologist' $$;
revoke all on function public.cm_role() from public;
revoke all on function public.cm_assigned(uuid) from public;
grant execute on function public.cm_role(),public.cm_assigned(uuid) to authenticated;
alter table public.profiles enable row level security;
alter table public.patient_assignments enable row level security;
alter table public.emotional_entries enable row level security;
alter table public.clinical_notes enable row level security;
alter table public.appointments enable row level security;

-- Replace old profile policies because permissive policies combine with OR.
do $$ declare existing record; begin
  for existing in select policyname from pg_policies where schemaname='public' and tablename='profiles' loop
    execute format('drop policy %I on public.profiles',existing.policyname);
  end loop;
end $$;
revoke all on public.profiles,public.patient_assignments,public.emotional_entries,public.clinical_notes,public.appointments from anon,authenticated;
grant select on public.profiles,public.patient_assignments to authenticated;
grant select,insert on public.emotional_entries,public.clinical_notes,public.appointments to authenticated;
grant update(shared) on public.emotional_entries to authenticated;
create policy profile_read on public.profiles for select to authenticated using (id=auth.uid() or public.cm_assigned(id));
create policy assignment_read on public.patient_assignments for select to authenticated using (psychologist_id=auth.uid() and public.cm_role()='psychologist');
create policy entry_read on public.emotional_entries for select to authenticated using (patient_id=auth.uid() or (shared and public.cm_assigned(patient_id)));
create policy entry_create on public.emotional_entries for insert to authenticated with check (patient_id=auth.uid() and public.cm_role() in ('patient','child_patient'));
create policy entry_share on public.emotional_entries for update to authenticated using (patient_id=auth.uid()) with check (patient_id=auth.uid());
create policy note_read on public.clinical_notes for select to authenticated using (psychologist_id=auth.uid() and public.cm_assigned(patient_id));
create policy note_create on public.clinical_notes for insert to authenticated with check (psychologist_id=auth.uid() and public.cm_assigned(patient_id));
create policy appointment_read on public.appointments for select to authenticated using (patient_id=auth.uid() or (psychologist_id=auth.uid() and public.cm_assigned(patient_id)));
create policy appointment_create on public.appointments for insert to authenticated with check (psychologist_id=auth.uid() and public.cm_assigned(patient_id) and starts_at > now());

create function public.cm_validate_assignment() returns trigger language plpgsql security definer set search_path='' as $$ begin
  if not exists(select 1 from public.profiles where id=new.psychologist_id and role='psychologist')
    or not exists(select 1 from public.profiles where id=new.patient_id and role in ('patient','child_patient')) then
    raise exception 'Invalid psychologist/patient roles';
  end if; return new;
end $$;
revoke all on function public.cm_validate_assignment() from public;
create trigger validate_assignment before insert or update on public.patient_assignments for each row execute function public.cm_validate_assignment();
commit;
