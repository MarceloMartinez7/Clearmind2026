-- OPTIONAL: run after schema/clearmind_base.sql, only if agenda/notes are needed.
-- Does not alter emotional_records, consent_events, profiles, or existing policies.
begin;
create table public.clinical_notes (
  id uuid primary key default gen_random_uuid(),
  psychologist_id uuid not null references public.profiles(id) on delete restrict,
  patient_id uuid not null references public.patients(user_id) on delete restrict,
  content text not null check (char_length(trim(content)) between 2 and 4000),
  created_at timestamptz not null default now()
);
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  psychologist_id uuid not null references public.profiles(id) on delete restrict,
  patient_id uuid not null references public.patients(user_id) on delete restrict,
  starts_at timestamptz not null,
  duration integer not null check (duration in (30,45,50,60)),
  mode text not null check (mode in ('Presencial','Videollamada')),
  created_at timestamptz not null default now()
);
create index appointments_psychologist_date on public.appointments(psychologist_id,starts_at);
create index notes_psychologist_patient on public.clinical_notes(psychologist_id,patient_id);
alter table public.clinical_notes enable row level security;
alter table public.appointments enable row level security;
revoke all on public.clinical_notes,public.appointments from public,anon,authenticated;
grant select,insert on public.clinical_notes,public.appointments to authenticated;
create policy note_read on public.clinical_notes for select to authenticated using (psychologist_id=auth.uid() and private.is_assigned_therapist(patient_id));
create policy note_create on public.clinical_notes for insert to authenticated with check (psychologist_id=auth.uid() and private.is_assigned_therapist(patient_id));
create policy appointment_read on public.appointments for select to authenticated using (patient_id=auth.uid() or (psychologist_id=auth.uid() and private.is_assigned_therapist(patient_id)));
create policy appointment_create on public.appointments for insert to authenticated with check (psychologist_id=auth.uid() and private.is_assigned_therapist(patient_id) and starts_at > now());
commit;
