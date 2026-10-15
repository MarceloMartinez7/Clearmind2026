-- SOLO CUENTAS FICTICIAS DE PRUEBA.
-- Primero crear en Supabase > Authentication > Users > Add user:
--   paciente.prueba@example.com
--   psicologa.prueba@example.com
-- Elegir contraseñas y activar Auto Confirm User para estas cuentas ficticias.
-- Luego ejecutar este archivo en SQL Editor con el esquema base ya instalado.
-- No inserta directamente en auth.users ni cambia contraseñas.
-- Consentimiento simulado: no representa aceptación de una persona real.

BEGIN;

DO $$
DECLARE
    test_patient_id UUID;
    test_therapist_id UUID;
    latest_consent public.consent_events%ROWTYPE;
BEGIN
    SELECT id INTO test_patient_id
    FROM auth.users WHERE lower(email) = 'paciente.prueba@example.com';

    SELECT id INTO test_therapist_id
    FROM auth.users WHERE lower(email) = 'psicologa.prueba@example.com';

    IF test_patient_id IS NULL OR test_therapist_id IS NULL THEN
        RAISE EXCEPTION 'Primero crear ambas cuentas de prueba en Authentication > Users: paciente.prueba@example.com y psicologa.prueba@example.com';
    END IF;

    IF EXISTS (
        SELECT 1 FROM auth.users
        WHERE id IN (test_patient_id, test_therapist_id)
          AND email_confirmed_at IS NULL
    ) THEN
        RAISE EXCEPTION 'Las dos cuentas de prueba deben tener el correo confirmado.';
    END IF;

    -- Evitar reutilizar perfiles que ya pertenecen a otro flujo.
    IF EXISTS (
        SELECT 1 FROM public.profiles
        WHERE (id = test_patient_id AND
               (role <> 'patient' OR full_name NOT IN ('Usuario', 'Paciente de prueba')))
           OR (id = test_therapist_id AND
               (role NOT IN ('patient', 'psychologist') OR
                full_name NOT IN ('Usuario', 'Psicóloga de prueba')))
    ) THEN
        RAISE EXCEPTION 'Uno de los perfiles ya tiene otro nombre o rol. Revisarlo antes de usar estas cuentas de prueba.';
    END IF;

    INSERT INTO public.profiles (id, full_name, role)
    VALUES
        (test_patient_id, 'Paciente de prueba', 'patient'),
        (test_therapist_id, 'Psicóloga de prueba', 'psychologist')
    ON CONFLICT (id) DO UPDATE
        SET full_name = EXCLUDED.full_name, role = EXCLUDED.role;

    INSERT INTO public.patients (user_id, date_of_birth, service_line, status)
    VALUES (test_patient_id, DATE '1995-05-15', 'clearmind', 'active')
    ON CONFLICT (user_id) DO NOTHING;

    IF NOT EXISTS (
        SELECT 1 FROM public.patients
        WHERE user_id = test_patient_id
          AND date_of_birth = DATE '1995-05-15'
          AND service_line = 'clearmind' AND status = 'active'
    ) THEN
        RAISE EXCEPTION 'La ficha existente del paciente no coincide con la ficha ficticia esperada.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.therapist_patients
        WHERE patient_id = test_patient_id AND status = 'active'
          AND therapist_id <> test_therapist_id
    ) THEN
        RAISE EXCEPTION 'El paciente de prueba ya tiene otra psicóloga asignada.';
    END IF;

    INSERT INTO public.therapist_patients (therapist_id, patient_id, status)
    VALUES (test_therapist_id, test_patient_id, 'active')
    ON CONFLICT (therapist_id, patient_id) DO NOTHING;

    IF NOT EXISTS (
        SELECT 1 FROM public.therapist_patients
        WHERE therapist_id = test_therapist_id
          AND patient_id = test_patient_id AND status = 'active'
    ) THEN
        RAISE EXCEPTION 'La asignación de prueba existente está finalizada. Revisarla antes de continuar.';
    END IF;

    SELECT * INTO latest_consent
    FROM public.consent_events
    WHERE patient_id = test_patient_id
      AND consent_type = 'emotional_data_processing'
    ORDER BY created_at DESC, id DESC LIMIT 1;

    IF latest_consent.id IS NULL THEN
        INSERT INTO public.consent_events
            (patient_id, consent_type, event_type, document_version, actor_id)
        VALUES
            (test_patient_id, 'emotional_data_processing', 'accepted',
             'test-only-v1', test_patient_id);
    ELSIF latest_consent.event_type <> 'accepted'
       OR latest_consent.document_version <> 'test-only-v1'
       OR latest_consent.actor_id <> test_patient_id THEN
        RAISE EXCEPTION 'Existe otro consentimiento o una revocación. El script no lo reemplaza.';
    END IF;
END;
$$;

-- Resultado esperado: dos perfiles, paciente con asignación activa
-- y consentimiento de prueba. No se generan registros emocionales.
SELECT u.email, p.full_name, p.role,
       EXISTS (
           SELECT 1 FROM public.therapist_patients tp
           WHERE tp.patient_id = p.id AND tp.status = 'active'
       ) AS patient_has_active_assignment,
       CASE WHEN p.role = 'patient' THEN
           private.has_active_consent(p.id, 'emotional_data_processing')
       END AS patient_has_active_consent
FROM auth.users u
JOIN public.profiles p ON p.id = u.id
WHERE lower(u.email) IN
    ('paciente.prueba@example.com', 'psicologa.prueba@example.com')
ORDER BY p.role;

COMMIT;
