-- One responsible psychologist per patient; multiple professionals per app.
-- Apply after patient accounts (003/004). Existing assignments stay intact.
BEGIN;

CREATE FUNCTION public.list_care_team()
RETURNS TABLE(id UUID, full_name TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id=(SELECT auth.uid()) AND pr.role IN ('psychologist','admin'))
        OR private.patient_password_change_required((SELECT auth.uid())) THEN RAISE EXCEPTION 'forbidden'; END IF;
    RETURN QUERY SELECT pr.id,pr.full_name FROM public.profiles pr WHERE pr.role='psychologist' ORDER BY pr.full_name,pr.id;
END;
$$;

-- Administrative metadata only. Does not grant access to records or diaries.
CREATE FUNCTION public.list_patient_assignments()
RETURNS TABLE(patient_id UUID,full_name TEXT,service_line TEXT,status TEXT,therapist_id UUID,therapist_name TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id=(SELECT auth.uid()) AND pr.role='admin')
        THEN RAISE EXCEPTION 'forbidden'; END IF;
    RETURN QUERY SELECT p.user_id,pr.full_name,p.service_line,p.status,tp.therapist_id,tpr.full_name
        FROM public.patients p JOIN public.profiles pr ON pr.id=p.user_id
        LEFT JOIN public.therapist_patients tp ON tp.patient_id=p.user_id AND tp.status='active'
        LEFT JOIN public.profiles tpr ON tpr.id=tp.therapist_id ORDER BY pr.full_name,p.user_id;
END;
$$;

CREATE FUNCTION public.assign_patient_psychologist(p_patient_id UUID,p_therapist_id UUID,p_expected_therapist_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor UUID:=(SELECT auth.uid()); actor_role TEXT; previous UUID;
BEGIN
    SELECT role INTO actor_role FROM public.profiles WHERE id=actor;
    IF actor_role IS NULL OR actor_role NOT IN ('psychologist','admin')
        OR private.patient_password_change_required(actor) THEN RAISE EXCEPTION 'forbidden'; END IF;
    -- Serialize assignment changes and reject stale forms, including admin forms.
    PERFORM 1 FROM public.patients WHERE user_id=p_patient_id AND status IN ('active','paused') FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'patient_unavailable'; END IF;
    SELECT therapist_id INTO previous FROM public.therapist_patients WHERE patient_id=p_patient_id AND status='active';
    IF actor_role='psychologist' AND previous IS DISTINCT FROM actor THEN RAISE EXCEPTION 'forbidden'; END IF;
    IF previous IS DISTINCT FROM p_expected_therapist_id THEN RAISE EXCEPTION 'assignment_changed'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_therapist_id AND role='psychologist') THEN RAISE EXCEPTION 'invalid_psychologist'; END IF;
    -- Do not transfer an account halfway through provisioning/password reset.
    IF EXISTS (SELECT 1 FROM public.patient_invitations WHERE patient_id=p_patient_id AND (coalesce(credentials_ready_at,activated_at) IS NULL OR operation_id IS NOT NULL))
        OR EXISTS (SELECT 1 FROM private.patient_account_security WHERE patient_id=p_patient_id AND operation_id IS NOT NULL)
        THEN RAISE EXCEPTION 'account_busy'; END IF;
    IF previous=p_therapist_id THEN RETURN; END IF;
    UPDATE public.therapist_patients SET status='ended',ended_at=now() WHERE patient_id=p_patient_id AND status='active';
    INSERT INTO public.therapist_patients(therapist_id,patient_id) VALUES(p_therapist_id,p_patient_id)
        ON CONFLICT(therapist_id,patient_id) DO UPDATE SET status='active',assigned_at=now(),ended_at=NULL;
    INSERT INTO public.security_audit(actor_id,action,table_name,record_key,metadata)
        VALUES(actor,'patient_psychologist_assigned','therapist_patients',p_patient_id::TEXT,
            jsonb_build_object('previous_therapist_id',previous,'therapist_id',p_therapist_id));
END;
$$;

-- The Edge Function verifies the actor; this wrapper validates the selected
-- professional again before creating a patient directly in their caseload.
CREATE FUNCTION public.begin_assigned_patient_account(p_actor_id UUID,p_therapist_id UUID,p_details JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE reservation JSONB;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_actor_id AND role='psychologist')
        OR private.patient_password_change_required(p_actor_id) THEN RAISE EXCEPTION 'forbidden'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=p_therapist_id AND role='psychologist') THEN RAISE EXCEPTION 'invalid_psychologist'; END IF;
    reservation:=public.begin_patient_account(p_therapist_id,p_details);
    INSERT INTO public.security_audit(actor_id,action,table_name,record_key,metadata)
        VALUES(p_actor_id,'patient_account_requested','patient_invitations',reservation->>'id',jsonb_build_object('therapist_id',p_therapist_id));
    RETURN reservation;
END;
$$;

REVOKE ALL ON FUNCTION public.list_care_team() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.list_patient_assignments() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.assign_patient_psychologist(UUID,UUID,UUID) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.begin_assigned_patient_account(UUID,UUID,JSONB) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.list_care_team(),public.list_patient_assignments(),public.assign_patient_psychologist(UUID,UUID,UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.begin_assigned_patient_account(UUID,UUID,JSONB) TO service_role;

-- Check the assignment after obtaining the same patient lock as transfers.
CREATE OR REPLACE FUNCTION public.begin_patient_password_reset(p_therapist_id UUID,p_patient_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE security private.patient_account_security; lease UUID:=gen_random_uuid();
BEGIN
    PERFORM 1 FROM public.patients WHERE user_id=p_patient_id FOR UPDATE;
    IF NOT EXISTS(SELECT 1 FROM public.profiles pr JOIN public.therapist_patients tp ON tp.therapist_id=pr.id
        JOIN public.patients p ON p.user_id=tp.patient_id JOIN public.profiles pp ON pp.id=p.user_id
        WHERE pr.id=p_therapist_id AND pr.role='psychologist' AND tp.patient_id=p_patient_id AND tp.status='active'
            AND p.status IN ('active','paused') AND pp.role IN ('patient','child_patient')) THEN RAISE EXCEPTION 'forbidden'; END IF;
    SELECT * INTO security FROM private.patient_account_security WHERE patient_id=p_patient_id FOR UPDATE;
    IF security.operation_id IS NOT NULL AND security.required_at>now()-INTERVAL '5 minutes' THEN RAISE EXCEPTION 'busy'; END IF;
    INSERT INTO private.patient_account_security(patient_id,operation_id) VALUES(p_patient_id,lease)
    ON CONFLICT(patient_id) DO UPDATE SET must_change_password=TRUE,baseline_password_hash=NULL,
        operation_id=EXCLUDED.operation_id,required_at=now(),changed_at=NULL;
    RETURN jsonb_build_object('patient_id',p_patient_id,'operation_id',lease);
END;
$$;
CREATE OR REPLACE FUNCTION public.set_patient_followup_status(p_therapist_id UUID,p_patient_id UUID,p_status TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    PERFORM 1 FROM public.patients WHERE user_id=p_patient_id FOR UPDATE;
    IF p_status NOT IN ('active','paused') OR NOT EXISTS(SELECT 1 FROM public.profiles pr
        JOIN public.therapist_patients tp ON tp.therapist_id=pr.id
        WHERE pr.id=p_therapist_id AND pr.role='psychologist' AND tp.patient_id=p_patient_id AND tp.status='active') THEN RAISE EXCEPTION 'forbidden'; END IF;
    UPDATE public.patients SET status=p_status WHERE user_id=p_patient_id AND status IN ('active','paused');
    IF NOT FOUND THEN RAISE EXCEPTION 'forbidden'; END IF;
END;
$$;
NOTIFY pgrst, 'reload schema';
COMMIT;
