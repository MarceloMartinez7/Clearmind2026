-- Free writing shared with the currently assigned psychologist.
-- Apply after migrations 003 and 004. The user's base schema stays unchanged.
BEGIN;
CREATE TABLE public.patient_diary_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES public.patients(user_id) ON DELETE RESTRICT,
    title TEXT NOT NULL DEFAULT '' CHECK (length(title) <= 150),
    content TEXT NOT NULL CHECK (length(trim(content)) BETWEEN 1 AND 10000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX patient_diary_entries_patient_date ON public.patient_diary_entries(patient_id, created_at DESC);
ALTER TABLE public.patient_diary_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.patient_diary_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.patient_diary_entries TO authenticated;
GRANT INSERT (patient_id, title, content) ON public.patient_diary_entries TO authenticated;
GRANT ALL ON public.patient_diary_entries TO service_role;

CREATE POLICY diary_read_authorized ON public.patient_diary_entries FOR SELECT TO authenticated
USING (patient_id = (SELECT auth.uid()) OR private.is_assigned_therapist(patient_id));
CREATE POLICY diary_insert_own ON public.patient_diary_entries FOR INSERT TO authenticated
WITH CHECK (
    patient_id = (SELECT auth.uid())
    AND private.has_active_consent(patient_id, 'emotional_data_processing')
    AND EXISTS (SELECT 1 FROM public.patients p WHERE p.user_id = patient_id AND p.status = 'active')
);
CREATE POLICY diary_requires_personal_password_select ON public.patient_diary_entries AS RESTRICTIVE FOR SELECT TO authenticated
USING (NOT private.patient_password_change_required((SELECT auth.uid())));
CREATE POLICY diary_requires_personal_password_insert ON public.patient_diary_entries AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (NOT private.patient_password_change_required((SELECT auth.uid())));

-- Audit identifiers only; never copy the patient's words into audit metadata.
CREATE TRIGGER audit_patient_diary_entries AFTER INSERT OR UPDATE OR DELETE ON public.patient_diary_entries
FOR EACH ROW EXECUTE FUNCTION private.audit_sensitive_change();
COMMIT;
