-- Apply after clearmind_base.sql. Does not create or accept consent events.
BEGIN;

CREATE TABLE public.patient_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    therapist_id UUID NOT NULL REFERENCES public.profiles(id),
    patient_id UUID UNIQUE REFERENCES public.patients(user_id),
    email TEXT NOT NULL UNIQUE CHECK (email = lower(trim(email)) AND length(email) <= 254),
    full_name TEXT NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 150),
    date_of_birth DATE NOT NULL CHECK (date_of_birth BETWEEN DATE '1900-01-01' AND CURRENT_DATE),
    service_line TEXT NOT NULL CHECK (service_line IN ('clearmind', 'clearmind_kids')),
    guardian_name TEXT,
    guardian_email TEXT,
    guardian_relationship TEXT CHECK (guardian_relationship IN ('mother', 'father', 'guardian', 'other')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at TIMESTAMPTZ,
    activated_at TIMESTAMPTZ,
    delivery_failed BOOLEAN NOT NULL DEFAULT FALSE,
    operation_id UUID,
    operation_started_at TIMESTAMPTZ,
    CHECK (NOT (service_line = 'clearmind_kids' OR date_of_birth > (CURRENT_DATE - INTERVAL '18 years')::DATE)
        OR (guardian_name IS NOT NULL AND length(trim(guardian_name)) BETWEEN 2 AND 150 AND guardian_email IS NOT NULL AND guardian_relationship IS NOT NULL))
);
CREATE INDEX patient_invitations_therapist ON public.patient_invitations(therapist_id, created_at DESC);
ALTER TABLE public.patient_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.patient_invitations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.patient_invitations TO authenticated;
GRANT ALL ON public.patient_invitations TO service_role;
CREATE POLICY invitations_read_own_consultory ON public.patient_invitations FOR SELECT TO authenticated
USING (therapist_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND role = 'psychologist')
    AND (patient_id IS NULL OR private.is_assigned_therapist(patient_id)));

-- Only the authenticated Edge Function may call these service-only RPCs.
-- An expiring lease prevents duplicate mail and survives interrupted requests.
CREATE FUNCTION public.begin_patient_invitation(p_therapist_id UUID, p_details JSONB DEFAULT NULL, p_invitation_id UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE invitation public.patient_invitations; account_id UUID; account_invitation TEXT;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_therapist_id AND role = 'psychologist') THEN
        RAISE EXCEPTION 'forbidden';
    END IF;
    IF p_invitation_id IS NULL THEN
        INSERT INTO public.patient_invitations(therapist_id,email,full_name,date_of_birth,service_line,guardian_name,guardian_email,guardian_relationship)
        VALUES (p_therapist_id,lower(trim(p_details->>'email')),trim(p_details->>'full_name'),
            (p_details->>'date_of_birth')::DATE,p_details->>'service_line',
            nullif(trim(p_details->>'guardian_name'),''),nullif(lower(trim(p_details->>'guardian_email')),''),nullif(p_details->>'guardian_relationship',''))
        ON CONFLICT (email) DO NOTHING;
        SELECT * INTO invitation FROM public.patient_invitations WHERE email = lower(trim(p_details->>'email')) FOR UPDATE;
        IF invitation.therapist_id IS DISTINCT FROM p_therapist_id
            OR invitation.full_name IS DISTINCT FROM trim(p_details->>'full_name')
            OR invitation.date_of_birth IS DISTINCT FROM (p_details->>'date_of_birth')::DATE
            OR invitation.service_line IS DISTINCT FROM p_details->>'service_line'
            OR invitation.guardian_name IS DISTINCT FROM nullif(trim(p_details->>'guardian_name'),'')
            OR invitation.guardian_email IS DISTINCT FROM nullif(lower(trim(p_details->>'guardian_email')),'')
            OR invitation.guardian_relationship IS DISTINCT FROM nullif(p_details->>'guardian_relationship','') THEN
            RAISE EXCEPTION 'email_conflict';
        END IF;
    ELSE
        SELECT * INTO invitation FROM public.patient_invitations WHERE id = p_invitation_id FOR UPDATE;
    END IF;
    IF invitation.id IS NULL OR invitation.therapist_id <> p_therapist_id
        OR (invitation.patient_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.therapist_patients
            WHERE therapist_id = p_therapist_id AND patient_id = invitation.patient_id AND status = 'active')) THEN
        RAISE EXCEPTION 'forbidden';
    END IF;
    IF invitation.activated_at IS NOT NULL THEN RAISE EXCEPTION 'already_activated'; END IF;
    IF invitation.operation_started_at > now() - INTERVAL '5 minutes' THEN RAISE EXCEPTION 'busy'; END IF;
    IF invitation.sent_at > now() - INTERVAL '60 seconds' THEN RAISE EXCEPTION 'rate_limited'; END IF;
    SELECT id,raw_app_meta_data->>'clearmind_invitation_id' INTO account_id,account_invitation
        FROM auth.users WHERE lower(email) = invitation.email;
    IF account_id IS NOT NULL AND account_invitation IS DISTINCT FROM invitation.id::TEXT THEN RAISE EXCEPTION 'email_conflict'; END IF;
    UPDATE public.patient_invitations SET operation_id = gen_random_uuid(), operation_started_at = now()
        WHERE id = invitation.id RETURNING * INTO invitation;
    RETURN to_jsonb(invitation) || jsonb_build_object('auth_user_id',account_id);
END;
$$;

-- Auth is external to the database transaction. The immutable admin metadata
-- links only accounts made by this workflow; existing accounts are never adopted.
CREATE FUNCTION public.provision_patient_invitation(p_invitation_id UUID, p_operation_id UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE invitation public.patient_invitations; account_id UUID;
BEGIN
    SELECT * INTO invitation FROM public.patient_invitations WHERE id = p_invitation_id FOR UPDATE;
    IF invitation.id IS NULL OR invitation.operation_id IS DISTINCT FROM p_operation_id OR p_operation_id IS NULL THEN RAISE EXCEPTION 'busy'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = invitation.therapist_id AND role = 'psychologist') THEN RAISE EXCEPTION 'forbidden'; END IF;
    SELECT id INTO account_id FROM auth.users WHERE lower(email) = invitation.email
        AND raw_app_meta_data->>'clearmind_invitation_id' = invitation.id::TEXT;
    IF account_id IS NULL THEN RAISE EXCEPTION 'account_missing'; END IF;
    IF invitation.patient_id IS NULL THEN
        UPDATE public.profiles SET full_name = invitation.full_name,
            role = CASE WHEN invitation.service_line = 'clearmind_kids' THEN 'child_patient' ELSE 'patient' END WHERE id = account_id;
        INSERT INTO public.patients(user_id,date_of_birth,service_line) VALUES(account_id,invitation.date_of_birth,invitation.service_line);
        INSERT INTO public.therapist_patients(therapist_id,patient_id) VALUES(invitation.therapist_id,account_id);
        UPDATE public.patient_invitations SET patient_id = account_id WHERE id = invitation.id;
    END IF;
    RETURN account_id;
END;
$$;

CREATE FUNCTION public.finish_patient_invitation(p_invitation_id UUID, p_operation_id UUID, p_sent BOOLEAN)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    UPDATE public.patient_invitations SET sent_at = CASE WHEN p_sent THEN now() ELSE sent_at END,
        delivery_failed = NOT p_sent, operation_id = NULL, operation_started_at = NULL
    WHERE id = p_invitation_id AND operation_id = p_operation_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'busy'; END IF;
END;
$$;

CREATE FUNCTION public.set_patient_followup_status(p_therapist_id UUID, p_patient_id UUID, p_status TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF p_status NOT IN ('active','paused') OR NOT EXISTS (SELECT 1 FROM public.profiles pr
        JOIN public.therapist_patients tp ON tp.therapist_id = pr.id
        WHERE pr.id = p_therapist_id AND pr.role = 'psychologist' AND tp.patient_id = p_patient_id AND tp.status = 'active') THEN
        RAISE EXCEPTION 'forbidden';
    END IF;
    UPDATE public.patients SET status = p_status WHERE user_id = p_patient_id AND status IN ('active','paused');
    IF NOT FOUND THEN RAISE EXCEPTION 'forbidden'; END IF;
END;
$$;

CREATE FUNCTION public.complete_patient_activation()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = (SELECT auth.uid()) AND coalesce(encrypted_password,'') <> '') THEN
        RAISE EXCEPTION 'password_required';
    END IF;
    UPDATE public.patient_invitations SET activated_at = coalesce(activated_at,now()) WHERE patient_id = (SELECT auth.uid());
    IF NOT FOUND THEN RAISE EXCEPTION 'invitation_missing'; END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.begin_patient_invitation(UUID,JSONB,UUID) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.provision_patient_invitation(UUID,UUID) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.finish_patient_invitation(UUID,UUID,BOOLEAN) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.set_patient_followup_status(UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.complete_patient_activation() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.begin_patient_invitation(UUID,JSONB,UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.provision_patient_invitation(UUID,UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_patient_invitation(UUID,UUID,BOOLEAN) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_patient_followup_status(UUID,UUID,TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_patient_activation() TO authenticated;

-- Pausing follow-up also stops new entries/edits without hiding history.
CREATE FUNCTION private.patient_followup_active(p_patient_id UUID)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT EXISTS (SELECT 1 FROM public.patients WHERE user_id = p_patient_id AND status = 'active');
$$;
REVOKE ALL ON FUNCTION private.patient_followup_active(UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.patient_followup_active(UUID) TO authenticated;
CREATE POLICY records_require_active_followup_insert ON public.emotional_records AS RESTRICTIVE FOR INSERT TO authenticated
    WITH CHECK (private.patient_followup_active(patient_id));
CREATE POLICY records_require_active_followup_update ON public.emotional_records AS RESTRICTIVE FOR UPDATE TO authenticated
    USING (private.patient_followup_active(patient_id)) WITH CHECK (private.patient_followup_active(patient_id));
COMMIT;
