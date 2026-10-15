-- Manual credentials. Never store plaintext passwords in application tables.
BEGIN;
ALTER TABLE public.patient_invitations ADD COLUMN credentials_ready_at TIMESTAMPTZ;
CREATE TABLE private.patient_account_security (
    patient_id UUID PRIMARY KEY REFERENCES public.profiles(id),
    must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
    baseline_password_hash TEXT,
    operation_id UUID,
    required_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    changed_at TIMESTAMPTZ
);
ALTER TABLE private.patient_account_security ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.patient_account_security FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION private.patient_password_change_required(p_user_id UUID)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT coalesce((SELECT must_change_password FROM private.patient_account_security WHERE patient_id=p_user_id),FALSE);
$$;
REVOKE ALL ON FUNCTION private.patient_password_change_required(UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.patient_password_change_required(UUID) TO authenticated;
CREATE FUNCTION public.patient_password_change_required()
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT private.patient_password_change_required((SELECT auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.patient_password_change_required() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.patient_password_change_required() TO authenticated;

CREATE FUNCTION public.begin_patient_account(p_therapist_id UUID,p_details JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE reservation JSONB; account_id UUID; security private.patient_account_security;
BEGIN
    reservation := public.begin_patient_invitation(p_therapist_id,p_details,NULL);
    IF reservation->>'credentials_ready_at' IS NOT NULL THEN RAISE EXCEPTION 'account_exists'; END IF;
    account_id := (reservation->>'auth_user_id')::UUID;
    IF account_id IS NOT NULL THEN
        SELECT * INTO security FROM private.patient_account_security WHERE patient_id=account_id FOR UPDATE;
        IF security.operation_id IS NOT NULL AND security.required_at>now()-INTERVAL '5 minutes' THEN RAISE EXCEPTION 'busy'; END IF;
        INSERT INTO private.patient_account_security(patient_id,operation_id) VALUES(account_id,(reservation->>'operation_id')::UUID)
        ON CONFLICT(patient_id) DO UPDATE SET must_change_password=TRUE,baseline_password_hash=NULL,
            operation_id=EXCLUDED.operation_id,required_at=now(),changed_at=NULL;
    END IF;
    RETURN reservation;
END;
$$;
CREATE FUNCTION public.provision_patient_account(p_invitation_id UUID,p_operation_id UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE account_id UUID; password_hash TEXT;
BEGIN
    account_id := public.provision_patient_invitation(p_invitation_id,p_operation_id);
    SELECT encrypted_password INTO password_hash FROM auth.users WHERE id=account_id;
    IF coalesce(password_hash,'')='' THEN RAISE EXCEPTION 'password_required'; END IF;
    INSERT INTO private.patient_account_security(patient_id,baseline_password_hash) VALUES(account_id,password_hash)
    ON CONFLICT(patient_id) DO UPDATE SET must_change_password=TRUE,baseline_password_hash=EXCLUDED.baseline_password_hash,
        operation_id=NULL,required_at=now(),changed_at=NULL;
    UPDATE public.patient_invitations SET credentials_ready_at=now(),activated_at=NULL,delivery_failed=FALSE,
        operation_id=NULL,operation_started_at=NULL WHERE id=p_invitation_id;
    INSERT INTO public.security_audit(actor_id,action,table_name,record_key)
        SELECT therapist_id,'patient_account_created','patients',account_id::TEXT FROM public.patient_invitations WHERE id=p_invitation_id;
    RETURN account_id;
END;
$$;
CREATE FUNCTION public.begin_patient_password_reset(p_therapist_id UUID,p_patient_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE security private.patient_account_security; lease UUID:=gen_random_uuid();
BEGIN
    IF NOT EXISTS(SELECT 1 FROM public.profiles pr JOIN public.therapist_patients tp ON tp.therapist_id=pr.id
        JOIN public.patients p ON p.user_id=tp.patient_id JOIN public.profiles pp ON pp.id=p.user_id
        WHERE pr.id=p_therapist_id AND pr.role='psychologist' AND tp.patient_id=p_patient_id AND tp.status='active'
            AND p.status IN ('active','paused') AND pp.role IN ('patient','child_patient')) THEN RAISE EXCEPTION 'forbidden'; END IF;
    -- Serialize first reset too, before a security row exists.
    PERFORM 1 FROM public.patients WHERE user_id=p_patient_id FOR UPDATE;
    SELECT * INTO security FROM private.patient_account_security WHERE patient_id=p_patient_id FOR UPDATE;
    IF security.operation_id IS NOT NULL AND security.required_at>now()-INTERVAL '5 minutes' THEN RAISE EXCEPTION 'busy'; END IF;
    INSERT INTO private.patient_account_security(patient_id,operation_id) VALUES(p_patient_id,lease)
    ON CONFLICT(patient_id) DO UPDATE SET must_change_password=TRUE,baseline_password_hash=NULL,
        operation_id=EXCLUDED.operation_id,required_at=now(),changed_at=NULL;
    RETURN jsonb_build_object('patient_id',p_patient_id,'operation_id',lease);
END;
$$;
CREATE FUNCTION public.finish_patient_password_reset(p_patient_id UUID,p_operation_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    UPDATE private.patient_account_security s SET baseline_password_hash=u.encrypted_password,operation_id=NULL
    FROM auth.users u WHERE s.patient_id=p_patient_id AND u.id=s.patient_id AND s.operation_id=p_operation_id
        AND p_operation_id IS NOT NULL AND coalesce(u.encrypted_password,'')<>'';
    IF NOT FOUND THEN RAISE EXCEPTION 'busy'; END IF;
    UPDATE public.patient_invitations SET credentials_ready_at=now(),activated_at=NULL WHERE patient_id=p_patient_id;
END;
$$;
CREATE FUNCTION public.cancel_patient_password_reset(p_patient_id UUID,p_operation_id UUID)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    -- Keep access blocked after a partial reset until the clinician retries.
    UPDATE private.patient_account_security SET operation_id=NULL WHERE patient_id=p_patient_id AND operation_id=p_operation_id;
END;
$$;
CREATE FUNCTION public.complete_patient_password_change()
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE security private.patient_account_security; current_hash TEXT; actor UUID:=(SELECT auth.uid());
BEGIN
    SELECT * INTO security FROM private.patient_account_security WHERE patient_id=actor FOR UPDATE;
    IF security.patient_id IS NULL OR NOT security.must_change_password THEN RETURN; END IF;
    SELECT encrypted_password INTO current_hash FROM auth.users WHERE id=actor;
    IF security.operation_id IS NOT NULL OR security.baseline_password_hash IS NULL
        OR coalesce(current_hash,'')='' OR current_hash=security.baseline_password_hash THEN RAISE EXCEPTION 'password_change_required'; END IF;
    UPDATE private.patient_account_security SET must_change_password=FALSE,baseline_password_hash=NULL,changed_at=now() WHERE patient_id=actor;
    UPDATE public.patient_invitations SET activated_at=now() WHERE patient_id=actor;
    INSERT INTO public.security_audit(actor_id,action,table_name,record_key) VALUES(actor,'patient_password_changed','patients',actor::TEXT);
END;
$$;
CREATE FUNCTION public.list_patient_accounts()
RETURNS TABLE(id UUID,patient_id UUID,full_name TEXT,email TEXT,service_line TEXT,guardian_name TEXT,
    created_at TIMESTAMPTZ,credentials_ready_at TIMESTAMPTZ,password_change_required BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM public.profiles pr WHERE pr.id=(SELECT auth.uid()) AND pr.role='psychologist') THEN RAISE EXCEPTION 'forbidden'; END IF;
    RETURN QUERY
    SELECT i.id,i.patient_id,i.full_name,i.email,i.service_line,i.guardian_name,i.created_at,coalesce(i.credentials_ready_at,i.activated_at),
        private.patient_password_change_required(i.patient_id)
    FROM public.patient_invitations i WHERE (i.patient_id IS NULL AND i.therapist_id=(SELECT auth.uid())) OR private.is_assigned_therapist(i.patient_id)
    UNION ALL
    SELECT NULL::UUID,p.user_id,pr.full_name,u.email::TEXT,p.service_line,NULL::TEXT,p.created_at,
        coalesce(s.changed_at,s.required_at,u.created_at),coalesce(s.must_change_password,FALSE)
    FROM public.therapist_patients tp JOIN public.patients p ON p.user_id=tp.patient_id
        JOIN public.profiles pr ON pr.id=p.user_id JOIN auth.users u ON u.id=p.user_id
        LEFT JOIN private.patient_account_security s ON s.patient_id=p.user_id
    WHERE tp.therapist_id=(SELECT auth.uid()) AND tp.status='active'
        AND NOT EXISTS(SELECT 1 FROM public.patient_invitations i WHERE i.patient_id=p.user_id);
END;
$$;
REVOKE ALL ON FUNCTION public.begin_patient_account(UUID,JSONB) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.provision_patient_account(UUID,UUID) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.begin_patient_password_reset(UUID,UUID) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.finish_patient_password_reset(UUID,UUID) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.cancel_patient_password_reset(UUID,UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_patient_account(UUID,JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.provision_patient_account(UUID,UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.begin_patient_password_reset(UUID,UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_patient_password_reset(UUID,UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_patient_password_reset(UUID,UUID) TO service_role;
REVOKE ALL ON FUNCTION public.complete_patient_password_change() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.list_patient_accounts() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.complete_patient_password_change() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_patient_accounts() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.complete_patient_activation() FROM authenticated;
CREATE POLICY records_require_personal_password_select ON public.emotional_records AS RESTRICTIVE FOR SELECT TO authenticated
    USING (NOT private.patient_password_change_required((SELECT auth.uid())));
CREATE POLICY records_require_personal_password_insert ON public.emotional_records AS RESTRICTIVE FOR INSERT TO authenticated
    WITH CHECK (NOT private.patient_password_change_required((SELECT auth.uid())));
CREATE POLICY records_require_personal_password_update ON public.emotional_records AS RESTRICTIVE FOR UPDATE TO authenticated
    USING (NOT private.patient_password_change_required((SELECT auth.uid()))) WITH CHECK (NOT private.patient_password_change_required((SELECT auth.uid())));
CREATE POLICY consent_requires_personal_password ON public.consent_events AS RESTRICTIVE FOR INSERT TO authenticated
    WITH CHECK (NOT private.patient_password_change_required((SELECT auth.uid())));
CREATE POLICY representatives_require_personal_password ON public.legal_representatives AS RESTRICTIVE FOR INSERT TO authenticated
    WITH CHECK (NOT private.patient_password_change_required((SELECT auth.uid())));
COMMIT;
