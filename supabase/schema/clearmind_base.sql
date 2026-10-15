-- ============================================================
-- CLEARMIND + CLEARMIND KIDS
-- Supabase / PostgreSQL - esquema inicial y políticas RLS
--
-- Ejecutar UNA SOLA VEZ en un proyecto Supabase NUEVO:
-- SQL Editor -> New query -> Run
--
-- No habilitar datos reales hasta probar permisos con cuentas
-- ficticias y revisar los requisitos legales aplicables.
--
-- Las altas, roles, asignaciones y verificaciones de representantes
-- deben gestionarse desde un entorno administrativo confiable.
-- Nunca exponer service_role en React.
-- ============================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

-- ------------------------------------------------------------
-- 1. Perfiles: el rol NO se acepta desde metadata del usuario.
-- ------------------------------------------------------------

CREATE TABLE public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
    full_name TEXT NOT NULL DEFAULT 'Usuario'
        CHECK (length(trim(full_name)) BETWEEN 2 AND 150),
    role TEXT NOT NULL DEFAULT 'patient'
        CHECK (role IN ('patient', 'child_patient', 'psychologist', 'admin')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION private.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.profiles (id, full_name, role)
    VALUES (
        NEW.id,
        COALESCE(
            NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
            'Usuario'
        ),
        'patient'
    );
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION private.handle_new_user();

-- No se concede UPDATE sobre profiles a usuarios autenticados.
-- Los cambios de nombre/rol se implementarán mediante un endpoint
-- administrativo confiable. Esto impide autoasignarse un rol.


-- ------------------------------------------------------------
-- 2. Ficha del paciente y línea de servicio
-- ------------------------------------------------------------

CREATE TABLE public.patients (
    user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE RESTRICT,
    date_of_birth DATE NOT NULL
        CHECK (date_of_birth BETWEEN DATE '1900-01-01' AND CURRENT_DATE),
    service_line TEXT NOT NULL
        CHECK (service_line IN ('clearmind', 'clearmind_kids')),
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'paused', 'closed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_patients_service_status
    ON public.patients(service_line, status);


-- ------------------------------------------------------------
-- 3. Relación psicóloga-paciente
-- Un paciente puede tener una sola asignación activa a la vez.
-- ------------------------------------------------------------

CREATE TABLE public.therapist_patients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    therapist_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    patient_id UUID NOT NULL REFERENCES public.patients(user_id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'ended')),
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ended_at TIMESTAMPTZ,
    CHECK (
        (status = 'active' AND ended_at IS NULL)
        OR (status = 'ended' AND ended_at IS NOT NULL)
    ),
    UNIQUE (therapist_id, patient_id)
);

CREATE UNIQUE INDEX one_active_therapist_per_patient
    ON public.therapist_patients(patient_id)
    WHERE status = 'active';

CREATE INDEX idx_therapist_patients_therapist
    ON public.therapist_patients(therapist_id, status);


-- ------------------------------------------------------------
-- 4. Representantes legales. La verificación no se hace desde
-- el cliente: debe realizarla un proceso administrativo confiable.
-- ------------------------------------------------------------

CREATE TABLE public.legal_representatives (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES public.patients(user_id) ON DELETE RESTRICT,
    representative_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    relationship TEXT NOT NULL
        CHECK (relationship IN ('mother', 'father', 'guardian', 'other')),
    verification_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (verification_status IN ('pending', 'verified', 'rejected')),
    verified_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (patient_id <> representative_id),
    CHECK (
        (verification_status = 'verified'
            AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
        OR
        (verification_status <> 'verified'
            AND verified_by IS NULL AND verified_at IS NULL)
    ),
    UNIQUE (patient_id, representative_id)
);


-- ------------------------------------------------------------
-- 5. Eventos de consentimiento/asentimiento.
-- Los eventos son append-only desde la API: no UPDATE/DELETE.
-- ------------------------------------------------------------

CREATE TABLE public.consent_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES public.patients(user_id) ON DELETE RESTRICT,
    consent_type TEXT NOT NULL
        CHECK (consent_type IN (
            'emotional_data_processing',
            'privacy_notice',
            'clinical_service',
            'minor_assent'
        )),
    event_type TEXT NOT NULL CHECK (event_type IN ('accepted', 'revoked')),
    document_version TEXT NOT NULL
        CHECK (length(document_version) BETWEEN 1 AND 100),
    actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_consent_patient_type_date
    ON public.consent_events(patient_id, consent_type, created_at DESC);

CREATE OR REPLACE FUNCTION private.set_consent_timestamp()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.created_at := now();
    RETURN NEW;
END;
$$;

CREATE TRIGGER set_consent_timestamp
BEFORE INSERT ON public.consent_events
FOR EACH ROW EXECUTE FUNCTION private.set_consent_timestamp();


-- ------------------------------------------------------------
-- 6. Registros emocionales
-- ------------------------------------------------------------

CREATE TABLE public.emotional_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES public.patients(user_id) ON DELETE RESTRICT,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    context TEXT NOT NULL CHECK (length(context) <= 10000),
    emotions TEXT[] NOT NULL CHECK (
        cardinality(emotions) BETWEEN 1 AND 2
        AND emotions <@ ARRAY[
            'tristeza', 'enojo', 'ansiedad', 'alegría', 'calma',
            'miedo', 'frustración', 'culpa', 'vergüenza', 'soledad',
            'esperanza', 'otra'
        ]::TEXT[]
    ),
    intensity SMALLINT NOT NULL CHECK (intensity BETWEEN 0 AND 10),
    associated_thought TEXT NOT NULL CHECK (length(associated_thought) <= 10000),
    behavior TEXT NOT NULL CHECK (length(behavior) <= 10000),
    coping_strategy TEXT NOT NULL CHECK (length(coping_strategy) <= 10000),
    current_feeling TEXT NOT NULL CHECK (length(current_feeling) <= 10000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_emotional_records_patient_date
    ON public.emotional_records(patient_id, recorded_at DESC);
CREATE INDEX idx_emotional_records_emotions
    ON public.emotional_records USING GIN(emotions);

CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

CREATE TRIGGER emotional_records_updated_at
BEFORE UPDATE ON public.emotional_records
FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();


-- ------------------------------------------------------------
-- 7. Solicitudes de acceso/corrección/eliminación de datos
-- ------------------------------------------------------------

CREATE TABLE public.data_subject_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    patient_id UUID NOT NULL REFERENCES public.patients(user_id) ON DELETE RESTRICT,
    request_type TEXT NOT NULL
        CHECK (request_type IN ('access', 'correction', 'deletion')),
    details TEXT CHECK (length(details) <= 5000),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'reviewing', 'completed', 'rejected')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


-- ------------------------------------------------------------
-- 8. Auditoría mínima de cambios sensibles
-- No registrar contenido emocional dentro de metadata.
-- ------------------------------------------------------------

CREATE TABLE public.security_audit (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID,
    action TEXT NOT NULL,
    table_name TEXT NOT NULL,
    record_key TEXT,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE INDEX idx_security_audit_date
    ON public.security_audit(occurred_at DESC);

CREATE OR REPLACE FUNCTION private.audit_sensitive_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    row_data JSONB;
BEGIN
    IF TG_OP = 'DELETE' THEN
        row_data := to_jsonb(OLD);
    ELSE
        row_data := to_jsonb(NEW);
    END IF;

    INSERT INTO public.security_audit (
        actor_id, action, table_name, record_key, metadata
    )
    VALUES (
        auth.uid(),
        TG_OP,
        TG_TABLE_NAME,
        row_data ->> 'id',
        jsonb_build_object('source', 'database_trigger')
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER audit_emotional_records
AFTER INSERT OR UPDATE OR DELETE ON public.emotional_records
FOR EACH ROW EXECUTE FUNCTION private.audit_sensitive_change();

CREATE TRIGGER audit_consent_events
AFTER INSERT OR UPDATE OR DELETE ON public.consent_events
FOR EACH ROW EXECUTE FUNCTION private.audit_sensitive_change();


-- ------------------------------------------------------------
-- 9. Funciones de autorización.
-- SECURITY DEFINER permite consultar relaciones sin recursión RLS.
-- No habilitar FORCE ROW LEVEL SECURITY en estas tablas sin revisar
-- estas funciones y sus propietarios.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.is_minor(p_patient_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.patients p
        WHERE p.user_id = p_patient_id
          AND p.date_of_birth > (CURRENT_DATE - INTERVAL '18 years')::DATE
    );
$$;

CREATE OR REPLACE FUNCTION private.is_assigned_therapist(p_patient_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.therapist_patients tp
        JOIN public.profiles pr ON pr.id = tp.therapist_id
        WHERE tp.patient_id = p_patient_id
          AND tp.therapist_id = (SELECT auth.uid())
          AND tp.status = 'active'
          AND pr.role = 'psychologist'
    );
$$;

CREATE OR REPLACE FUNCTION private.is_verified_representative(
    p_patient_id UUID,
    p_actor_id UUID
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.legal_representatives lr
        WHERE lr.patient_id = p_patient_id
          AND lr.representative_id = p_actor_id
          AND lr.verification_status = 'verified'
    );
$$;

CREATE OR REPLACE FUNCTION private.can_view_patient_profile(p_patient_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        p_patient_id = (SELECT auth.uid())
        OR private.is_assigned_therapist(p_patient_id)
        OR private.is_verified_representative(p_patient_id, (SELECT auth.uid()));
$$;

CREATE OR REPLACE FUNCTION private.has_active_consent(
    p_patient_id UUID,
    p_consent_type TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT COALESCE((
        SELECT ce.event_type = 'accepted'
        FROM public.consent_events ce
        WHERE ce.patient_id = p_patient_id
          AND ce.consent_type = p_consent_type
        ORDER BY ce.created_at DESC, ce.id DESC
        LIMIT 1
    ), FALSE);
$$;


-- ------------------------------------------------------------
-- 10. Activar RLS en TODAS las tablas de la aplicación
-- ------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.therapist_patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legal_representatives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emotional_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_subject_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit ENABLE ROW LEVEL SECURITY;


-- ------------------------------------------------------------
-- 11. Políticas de perfiles
-- La administración no obtiene acceso automático a notas clínicas.
-- ------------------------------------------------------------

CREATE POLICY profiles_read_authorized
ON public.profiles FOR SELECT TO authenticated
USING (private.can_view_patient_profile(id));

-- Sin UPDATE directo de perfiles/roles desde la API.


-- ------------------------------------------------------------
-- 12. Políticas de fichas de pacientes
-- La creación y modificación se realizan desde un backend confiable.
-- ------------------------------------------------------------

CREATE POLICY patients_read_authorized
ON public.patients FOR SELECT TO authenticated
USING (private.can_view_patient_profile(user_id));


-- ------------------------------------------------------------
-- 13. Políticas de asignaciones
-- Solo las partes de la relación pueden verla.
-- No hay INSERT/UPDATE/DELETE desde el cliente.
-- ------------------------------------------------------------

CREATE POLICY therapist_patients_read_related
ON public.therapist_patients FOR SELECT TO authenticated
USING (
    therapist_id = (SELECT auth.uid())
    OR patient_id = (SELECT auth.uid())
);


-- ------------------------------------------------------------
-- 14. Políticas de representantes
-- Se permite solicitar una vinculación pendiente.
-- Solo backend confiable puede verificar/rechazar.
-- ------------------------------------------------------------

CREATE POLICY representatives_read_related
ON public.legal_representatives FOR SELECT TO authenticated
USING (
    patient_id = (SELECT auth.uid())
    OR representative_id = (SELECT auth.uid())
    OR private.is_assigned_therapist(patient_id)
);

CREATE POLICY representatives_submit_pending
ON public.legal_representatives FOR INSERT TO authenticated
WITH CHECK (
    verification_status = 'pending'
    AND verified_by IS NULL
    AND verified_at IS NULL
    AND (
        patient_id = (SELECT auth.uid())
        OR representative_id = (SELECT auth.uid())
    )
);


-- ------------------------------------------------------------
-- 15. Políticas de consentimiento
-- Adultos aceptan por sí mismos; para menores se requiere
-- representante verificado, sin excluir el asentimiento del menor.
-- ------------------------------------------------------------

CREATE POLICY consent_read_related
ON public.consent_events FOR SELECT TO authenticated
USING (
    patient_id = (SELECT auth.uid())
    OR private.is_assigned_therapist(patient_id)
    OR private.is_verified_representative(patient_id, (SELECT auth.uid()))
);

CREATE POLICY consent_submit_valid_event
ON public.consent_events FOR INSERT TO authenticated
WITH CHECK (
    actor_id = (SELECT auth.uid())
    AND (
        (
            event_type = 'accepted'
            AND consent_type <> 'minor_assent'
            AND patient_id = (SELECT auth.uid())
            AND NOT private.is_minor(patient_id)
        )
        OR
        (
            event_type = 'accepted'
            AND consent_type <> 'minor_assent'
            AND private.is_minor(patient_id)
            AND private.is_verified_representative(patient_id, (SELECT auth.uid()))
        )
        OR
        (
            event_type = 'accepted'
            AND consent_type = 'minor_assent'
            AND patient_id = (SELECT auth.uid())
            AND private.is_minor(patient_id)
        )
        OR
        (
            event_type = 'revoked'
            AND (
                patient_id = (SELECT auth.uid())
                OR private.is_verified_representative(patient_id, (SELECT auth.uid()))
            )
        )
    )
);

-- Sin UPDATE/DELETE de eventos de consentimiento desde la API.


-- ------------------------------------------------------------
-- 16. Políticas de registros emocionales
-- Solo el paciente y su psicóloga actualmente asignada.
-- ------------------------------------------------------------

CREATE POLICY emotional_records_read_authorized
ON public.emotional_records FOR SELECT TO authenticated
USING (
    patient_id = (SELECT auth.uid())
    OR private.is_assigned_therapist(patient_id)
);

CREATE POLICY emotional_records_insert_own
ON public.emotional_records FOR INSERT TO authenticated
WITH CHECK (
    patient_id = (SELECT auth.uid())
    AND private.has_active_consent(patient_id, 'emotional_data_processing')
);

CREATE POLICY emotional_records_update_own
ON public.emotional_records FOR UPDATE TO authenticated
USING (
    patient_id = (SELECT auth.uid())
    AND private.has_active_consent(patient_id, 'emotional_data_processing')
)
WITH CHECK (
    patient_id = (SELECT auth.uid())
    AND private.has_active_consent(patient_id, 'emotional_data_processing')
);

-- No DELETE directo: se gestiona mediante proceso revisado.


-- ------------------------------------------------------------
-- 17. Políticas de solicitudes sobre datos
-- ------------------------------------------------------------

CREATE POLICY data_requests_read_related
ON public.data_subject_requests FOR SELECT TO authenticated
USING (
    patient_id = (SELECT auth.uid())
    OR private.is_assigned_therapist(patient_id)
);

CREATE POLICY data_requests_insert_own
ON public.data_subject_requests FOR INSERT TO authenticated
WITH CHECK (
    patient_id = (SELECT auth.uid())
    AND status = 'pending'
);

-- El estado se cambia mediante un proceso administrativo confiable.


-- ------------------------------------------------------------
-- 18. Auditoría: no accesible directamente por API
-- ------------------------------------------------------------

REVOKE ALL ON public.security_audit FROM PUBLIC, anon, authenticated;


-- ------------------------------------------------------------
-- 19. Privilegios SQL explícitos
-- RLS sigue aplicándose además de estos privilegios.
-- ------------------------------------------------------------

REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.patients FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.therapist_patients FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.legal_representatives FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.consent_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.emotional_records FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.data_subject_requests FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.profiles TO authenticated;
GRANT SELECT ON public.patients TO authenticated;
GRANT SELECT ON public.therapist_patients TO authenticated;
GRANT SELECT, INSERT ON public.legal_representatives TO authenticated;
GRANT SELECT, INSERT ON public.consent_events TO authenticated;
GRANT SELECT, INSERT ON public.emotional_records TO authenticated;
GRANT UPDATE (
    recorded_at, context, emotions, intensity,
    associated_thought, behavior, coping_strategy, current_feeling
) ON public.emotional_records TO authenticated;
GRANT SELECT, INSERT ON public.data_subject_requests TO authenticated;

GRANT EXECUTE ON FUNCTION private.is_minor(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_assigned_therapist(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_verified_representative(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_view_patient_profile(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION private.has_active_consent(UUID, TEXT) TO authenticated;

COMMIT;
