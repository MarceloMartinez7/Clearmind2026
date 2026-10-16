-- Idempotent offline submissions. Existing rows, policies and consents remain intact.
BEGIN;
ALTER TABLE public.emotional_records ADD COLUMN client_entry_id UUID;
CREATE UNIQUE INDEX emotional_records_client_entry ON public.emotional_records(patient_id,client_entry_id);
ALTER TABLE public.patient_diary_entries ADD COLUMN client_entry_id UUID;
ALTER TABLE public.patient_diary_entries ADD COLUMN written_at TIMESTAMPTZ;
CREATE UNIQUE INDEX diary_client_entry ON public.patient_diary_entries(patient_id,client_entry_id);
GRANT INSERT(client_entry_id,written_at) ON public.patient_diary_entries TO authenticated;
-- Agenda/notes are optional installations.
DO $$ BEGIN
  IF to_regclass('public.clinical_notes') IS NOT NULL THEN
    ALTER TABLE public.clinical_notes ADD COLUMN client_entry_id UUID;
    CREATE UNIQUE INDEX clinical_notes_client_entry ON public.clinical_notes(psychologist_id,client_entry_id);
  END IF;
  IF to_regclass('public.appointments') IS NOT NULL THEN
    ALTER TABLE public.appointments ADD COLUMN client_entry_id UUID;
    CREATE UNIQUE INDEX appointments_client_entry ON public.appointments(psychologist_id,client_entry_id);
  END IF;
END $$;
NOTIFY pgrst, 'reload schema';
COMMIT;
