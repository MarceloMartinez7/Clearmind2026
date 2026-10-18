-- Guard failures/disconnects against newer connections and rotate sync attempts fairly.
BEGIN;
ALTER TABLE private.google_calendar_connections ADD COLUMN last_sync_attempt_at timestamptz;

CREATE OR REPLACE FUNCTION public.google_calendar_admin(p_action text,p_actor uuid DEFAULT NULL,p_data jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c private.google_calendar_connections; o private.google_calendar_oauth; row_data jsonb; result jsonb; v_lease uuid;
BEGIN
  IF p_action='verify_job' THEN
    RETURN to_jsonb(EXISTS(SELECT 1 FROM private.google_calendar_scheduler WHERE token=p_data->>'token'));
  ELSIF p_action='due' THEN
    RETURN coalesce((SELECT jsonb_agg(psychologist_id) FROM (SELECT psychologist_id FROM private.google_calendar_connections
      WHERE calendar_id IS NOT NULL AND sync_error IS DISTINCT FROM 'reconnect'
        AND (lease_until IS NULL OR lease_until<=now())
        AND (last_synced_at IS NULL OR last_synced_at<=now()-interval '30 seconds')
      ORDER BY last_sync_attempt_at NULLS FIRST,psychologist_id LIMIT 10) q),'[]');
  END IF;
  IF p_actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_actor AND role='psychologist')
    OR private.patient_password_change_required(p_actor) THEN RAISE EXCEPTION 'forbidden'; END IF;
  -- Serialize operations for this professional, including first connection.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_actor::text,13));
  SELECT * INTO c FROM private.google_calendar_connections WHERE psychologist_id=p_actor FOR UPDATE;
  IF p_action='get' THEN RETURN CASE WHEN c.psychologist_id IS NULL THEN NULL ELSE to_jsonb(c) END;
  ELSIF p_action='oauth_start' THEN
    DELETE FROM private.google_calendar_oauth WHERE expires_at<now();
    INSERT INTO private.google_calendar_oauth(psychologist_id,state_hash,verifier) VALUES(p_actor,p_data->>'state_hash',p_data->>'verifier')
      ON CONFLICT(psychologist_id) DO UPDATE SET state_hash=excluded.state_hash,verifier=excluded.verifier,expires_at=now()+interval '10 minutes',consumed=false;
    INSERT INTO private.google_calendar_scheduler(singleton,endpoint) VALUES(true,p_data->>'endpoint')
      ON CONFLICT(singleton) DO UPDATE SET endpoint=excluded.endpoint;
    RETURN '{}'::jsonb;
  ELSIF p_action='oauth_consume' THEN
    UPDATE private.google_calendar_oauth SET consumed=true WHERE psychologist_id=p_actor AND state_hash=p_data->>'state_hash'
      AND expires_at>now() AND NOT consumed RETURNING * INTO o;
    IF o.psychologist_id IS NULL THEN RAISE EXCEPTION 'invalid_state'; END IF;
    RETURN to_jsonb(o);
  ELSIF p_action='oauth_finish' THEN
    DELETE FROM private.google_calendar_oauth WHERE psychologist_id=p_actor AND state_hash=p_data->>'state_hash' AND consumed AND expires_at>now() RETURNING * INTO o;
    IF o.psychologist_id IS NULL THEN RAISE EXCEPTION 'invalid_state'; END IF;
    INSERT INTO private.google_calendar_connections(psychologist_id,refresh_token) VALUES(p_actor,p_data->>'refresh_token')
      ON CONFLICT(psychologist_id) DO UPDATE SET refresh_token=excluded.refresh_token,generation=gen_random_uuid(),
        calendar_id=NULL,calendar_name=NULL,revision=gen_random_uuid(),lease=NULL,lease_until=NULL,last_synced_at=NULL,last_sync_attempt_at=NULL,sync_error=NULL;
    DELETE FROM public.google_calendar_events WHERE psychologist_id=p_actor;
    RETURN '{}'::jsonb;
  ELSIF p_action='disconnect' THEN
    -- Browser requests compare the connection observed before the transaction.
    IF p_data ? 'generation' AND c.generation::text IS DISTINCT FROM p_data->>'generation' THEN RAISE EXCEPTION 'connection_changed'; END IF;
    DELETE FROM private.google_calendar_oauth WHERE psychologist_id=p_actor;
    DELETE FROM private.google_calendar_connections WHERE psychologist_id=p_actor;
    DELETE FROM public.google_calendar_events WHERE psychologist_id=p_actor;
    RETURN '{}'::jsonb;
  END IF;
  IF c.psychologist_id IS NULL THEN RAISE EXCEPTION 'not_connected'; END IF;
  IF p_action='select' THEN
    IF c.generation::text IS DISTINCT FROM p_data->>'generation' THEN RAISE EXCEPTION 'connection_changed'; END IF;
    IF c.calendar_id IS DISTINCT FROM p_data->>'calendar_id' THEN
      DELETE FROM public.google_calendar_events WHERE psychologist_id=p_actor;
      UPDATE private.google_calendar_connections SET calendar_id=p_data->>'calendar_id',calendar_name=left(p_data->>'calendar_name',250),
        revision=gen_random_uuid(),last_synced_at=NULL,last_sync_attempt_at=NULL,sync_error=NULL,lease=NULL,lease_until=NULL WHERE psychologist_id=p_actor;
    END IF;
  ELSIF p_action='begin_sync' THEN
    IF c.calendar_id IS NULL OR c.lease_until>now() OR c.last_synced_at>now()-interval '30 seconds' THEN RETURN NULL; END IF;
    v_lease:=gen_random_uuid();
    UPDATE private.google_calendar_connections SET lease=v_lease,lease_until=now()+interval '3 minutes',last_sync_attempt_at=now() WHERE psychologist_id=p_actor RETURNING * INTO c;
    RETURN to_jsonb(c);
  ELSIF p_action='snapshot' THEN
    IF c.lease::text IS DISTINCT FROM p_data->>'lease' OR c.revision::text IS DISTINCT FROM p_data->>'revision'
      OR c.generation::text IS DISTINCT FROM p_data->>'generation' THEN RETURN 'false'::jsonb; END IF;
    -- Only after all Google pages succeeded: absent events include cancellations and moves outside the window.
    UPDATE public.google_calendar_events SET cancelled=true WHERE psychologist_id=p_actor;
    FOR row_data IN SELECT value FROM jsonb_array_elements(p_data->'events') LOOP
      INSERT INTO public.google_calendar_events(psychologist_id,calendar_id,event_id,title,starts_at,ends_at,all_day,start_date,end_date)
      VALUES(p_actor,c.calendar_id,row_data->>'event_id',left(row_data->>'title',250),(row_data->>'starts_at')::timestamptz,
        (row_data->>'ends_at')::timestamptz,(row_data->>'all_day')::boolean,(row_data->>'start_date')::date,(row_data->>'end_date')::date)
      ON CONFLICT(psychologist_id,calendar_id,event_id) DO UPDATE SET title=excluded.title,starts_at=excluded.starts_at,ends_at=excluded.ends_at,
        all_day=excluded.all_day,start_date=excluded.start_date,end_date=excluded.end_date,cancelled=false,
        patient_id=CASE WHEN excluded.all_day THEN NULL ELSE public.google_calendar_events.patient_id END;
    END LOOP;
    DELETE FROM public.google_calendar_events WHERE psychologist_id=p_actor AND cancelled AND ends_at<now()-interval '30 days';
    UPDATE private.google_calendar_connections SET last_synced_at=now(),sync_error=NULL,lease=NULL,lease_until=NULL WHERE psychologist_id=p_actor;
    RETURN 'true'::jsonb;
  ELSIF p_action='sync_failed' THEN
    IF c.generation::text=p_data->>'generation' AND c.revision::text=p_data->>'revision'
      AND (p_data->>'lease' IS NULL OR c.lease::text=p_data->>'lease') THEN
      UPDATE private.google_calendar_connections SET sync_error=p_data->>'error',lease=NULL,lease_until=NULL WHERE psychologist_id=p_actor;
      IF p_data->>'error'='reconnect' THEN UPDATE public.google_calendar_events SET cancelled=true WHERE psychologist_id=p_actor; END IF;
    END IF;
  ELSIF p_action='link' THEN
    IF nullif(p_data->>'patient_id','') IS NOT NULL THEN
      PERFORM 1 FROM public.patients WHERE user_id=(p_data->>'patient_id')::uuid FOR UPDATE;
      IF NOT EXISTS(SELECT 1 FROM public.therapist_patients WHERE therapist_id=p_actor AND patient_id=(p_data->>'patient_id')::uuid AND status='active') THEN RAISE EXCEPTION 'forbidden'; END IF;
    END IF;
    UPDATE public.google_calendar_events SET patient_id=nullif(p_data->>'patient_id','')::uuid,mode=p_data->>'mode'
      WHERE id=(p_data->>'id')::uuid AND psychologist_id=p_actor AND NOT cancelled AND NOT all_day;
    IF NOT FOUND THEN RAISE EXCEPTION 'event_unavailable'; END IF;
  ELSE RAISE EXCEPTION 'invalid_action'; END IF;
  RETURN '{}'::jsonb;
END;
$$;
REVOKE ALL ON FUNCTION public.google_calendar_admin(text,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.google_calendar_admin(text,uuid,jsonb) TO service_role;

NOTIFY pgrst,'reload schema';
COMMIT;
