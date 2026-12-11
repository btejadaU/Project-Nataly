-- ==============================================================================
-- PROJECT NATALY — DATOS COMPLETOS DE VERIFICACIÓN (TODAS LAS TABLAS, FASES 1–4)
-- ==============================================================================
-- Instrucciones:
--   1. Asegúrate de haber ejecutado primero `supabase/migration_fase4_horarios_boletines.sql`.
--   2. Pega y ejecuta este script completo en Supabase -> SQL Editor.
--   3. Es 100% idempotente: puedes ejecutarlo varias veces sin duplicar ni romper datos.
--
-- CREDENCIALES DE PRUEBA (Contraseña universal: PruebaNataly2026!)
--   • ADMINISTRADOR:
--       Email: admin@colegioejemplo.edu.co          | Clave: PruebaNataly2026!
--   • DOCENTE (Matemáticas + Apelación pendiente):
--       Email: alejandro.ramirez@colegioejemplo.edu.co | Clave: PruebaNataly2026!
--       (También entra con Cédula: 1001001001)
--   • ACUDIENTE CON 2 HIJOS (para probar ranking en selector de hijos y Boletín PDF):
--       Email: patricia.rodriguez@colegioejemplo.edu.co | Clave: PruebaNataly2026!
--       (También entra con Cédula: 1002002001 o Código: COL-7A-001)
--       Hijos vinculados:
--         1) María José Rodríguez (Séptimo A) -> Puesto #1 de 5 en su salón
--         2) Tomás Rodríguez      (Sexto A)   -> Puesto #2 de 3 en su salón
-- ==============================================================================

begin;

do $$
declare
  v_year integer := extract(year from current_date)::integer;

  -- Salones
  v_salon_101 uuid;
  v_salon_102 uuid;
  v_salon_104 uuid;
  v_salon_201 uuid;
  v_salon_203 uuid;
  v_salon_301 uuid;

  -- Grados
  v_grado_6 uuid;
  v_grado_7 uuid;
  v_grado_8 uuid;
  v_grado_9 uuid;

  -- Cursos
  v_curso_6a uuid;
  v_curso_7a uuid;
  v_curso_7b uuid;
  v_curso_8a uuid;
  v_curso_9a uuid;

  -- Asignaturas
  v_mat uuid;
  v_esp uuid;
  v_ing uuid;
  v_nat uuid;
  v_soc uuid;
  v_eti uuid;

  -- Usuarios (Admin + Docentes + Acudientes)
  v_admin uuid;
  v_prof_alejandro uuid;
  v_prof_juliana uuid;
  v_prof_felipe uuid;
  v_prof_laura uuid;
  v_prof_ricardo uuid;
  v_prof_camila uuid;

  v_acud_patricia uuid;
  v_acud_mauricio uuid;
  v_acud_adriana uuid;
  v_acud_carmen uuid;
  v_acud_roberto uuid;
  v_acud_teresa uuid;
  v_acud_beatriz uuid;
  v_acud_jose uuid;

  -- Estudiantes (7°A: 5 alumnos | 6°A: 3 alumnos | 7°B: 2 alumnos | 8°A: 2 alumnos)
  v_est_maria_7a uuid;
  v_est_juan_7a uuid;
  v_est_sofia_7a uuid;
  v_est_mateo_7a uuid;
  v_est_lucia_7a uuid;

  v_est_valeria_6a uuid;
  v_est_tomas_6a uuid;
  v_est_samuel_6a uuid;

  v_est_nicolas_7b uuid;
  v_est_gabriela_7b uuid;

  v_est_daniel_8a uuid;
  v_est_camilo_8a uuid;

  rec record;
  v_uid uuid;
begin
  -- ============================================================================
  -- 1. CONFIGURACIONES INSTITUCIONALES Y PERÍODOS ACADÉMICOS (P1 - P4)
  -- ============================================================================
  insert into public.configuracion (id, version_minima, url_actualizacion)
  values (1, '0.1.13', null)
  on conflict (id) do update set version_minima = excluded.version_minima;

  insert into public.configuracion_calificaciones (id, format, passing_value)
  values (true, 'one_five', 3.0)
  on conflict (id) do update
  set format = excluded.format,
      passing_value = excluded.passing_value;

  if to_regclass('public.configuracion_boletin') is not null then
    insert into public.configuracion_boletin (
      id, school_name, city, phone, subtitle,
      logo_url, signature_url, signer_title, show_signature,
      template_style, paper_color, header_color, header_text_color, border_color, accent_color
    )
    values (
      1,
      'Gimnasio Moderno Americano',
      'Melgar, Tolima',
      '3102303897',
      'Informe Periódico de Evaluación Académica',
      '/logo.png',
      null,
      'Rectoría / Coordinación Académica',
      true,
      'classic',
      '#FAF8F0',
      '#2F3542',
      '#FFFFFF',
      '#475569',
      '#334155'
    )
    on conflict (id) do update
    set school_name = excluded.school_name,
        city = excluded.city,
        phone = excluded.phone,
        subtitle = excluded.subtitle,
        signer_title = excluded.signer_title,
        show_signature = excluded.show_signature;
  end if;

  if to_regclass('public.periodos_academicos') is not null then
    insert into public.periodos_academicos (academic_year, period_number, name, start_date, end_date)
    values
      (v_year, 1, 'Periodo 1', make_date(v_year, 1, 15), make_date(v_year, 4, 5)),
      (v_year, 2, 'Periodo 2', make_date(v_year, 4, 6),  make_date(v_year, 6, 25)),
      (v_year, 3, 'Periodo 3', make_date(v_year, 7, 1),  make_date(v_year, 9, 20)),
      (v_year, 4, 'Periodo 4', make_date(v_year, 9, 21), make_date(v_year, 11, 30))
    on conflict (academic_year, period_number) do update
    set name = excluded.name,
        start_date = excluded.start_date,
        end_date = excluded.end_date,
        updated_at = now();
  end if;

  -- ============================================================================
  -- 2. SALONES FÍSICOS
  -- ============================================================================
  insert into public.salones (name, building) values ('Aula 101', 'Bloque A - Piso 1')
  on conflict (name) do update set building = excluded.building returning id into v_salon_101;

  insert into public.salones (name, building) values ('Aula 102', 'Bloque A - Piso 1')
  on conflict (name) do update set building = excluded.building returning id into v_salon_102;

  insert into public.salones (name, building) values ('Aula 104', 'Bloque A - Piso 1')
  on conflict (name) do update set building = excluded.building returning id into v_salon_104;

  insert into public.salones (name, building) values ('Aula 201', 'Bloque B - Piso 2')
  on conflict (name) do update set building = excluded.building returning id into v_salon_201;

  insert into public.salones (name, building) values ('Aula 203', 'Bloque B - Piso 2')
  on conflict (name) do update set building = excluded.building returning id into v_salon_203;

  insert into public.salones (name, building) values ('Laboratorio 301', 'Bloque C - Ciencias')
  on conflict (name) do update set building = excluded.building returning id into v_salon_301;

  -- ============================================================================
  -- 3. GRADOS ESCOLARES
  -- ============================================================================
  select id into v_grado_6 from public.grados where numeric_level = 6 or lower(name) = 'sexto' limit 1;
  if v_grado_6 is null then
    insert into public.grados (name, numeric_level) values ('Sexto', 6) returning id into v_grado_6;
  end if;

  select id into v_grado_7 from public.grados where numeric_level = 7 or lower(name) = 'séptimo' limit 1;
  if v_grado_7 is null then
    insert into public.grados (name, numeric_level) values ('Séptimo', 7) returning id into v_grado_7;
  end if;

  select id into v_grado_8 from public.grados where numeric_level = 8 or lower(name) = 'octavo' limit 1;
  if v_grado_8 is null then
    insert into public.grados (name, numeric_level) values ('Octavo', 8) returning id into v_grado_8;
  end if;

  select id into v_grado_9 from public.grados where numeric_level = 9 or lower(name) = 'noveno' limit 1;
  if v_grado_9 is null then
    insert into public.grados (name, numeric_level) values ('Noveno', 9) returning id into v_grado_9;
  end if;

  -- ============================================================================
  -- 4. ASIGNATURAS OFICIALES
  -- ============================================================================
  insert into public.asignaturas (name, icon, color) values ('Matemáticas', 'Calculator', 'purple')
  on conflict (name) do update set icon = excluded.icon returning id into v_mat;

  insert into public.asignaturas (name, icon, color) values ('Lengua Castellana', 'BookOpen', 'amber')
  on conflict (name) do update set icon = excluded.icon returning id into v_esp;

  insert into public.asignaturas (name, icon, color) values ('Inglés', 'Languages', 'blue')
  on conflict (name) do update set icon = excluded.icon returning id into v_ing;

  insert into public.asignaturas (name, icon, color) values ('Ciencias Naturales', 'Microscope', 'emerald')
  on conflict (name) do update set icon = excluded.icon returning id into v_nat;

  insert into public.asignaturas (name, icon, color) values ('Ciencias Sociales', 'Globe', 'indigo')
  on conflict (name) do update set icon = excluded.icon returning id into v_soc;

  insert into public.asignaturas (name, icon, color) values ('Ética y Valores', 'HeartHandshake', 'rose')
  on conflict (name) do update set icon = excluded.icon returning id into v_eti;

  -- ============================================================================
  -- 5. USUARIOS EN AUTH.USERS, IDENTITIES, PERFILES Y TABLAS POR ROL
  -- ============================================================================
  for rec in
    select *
    from (
      values
        ('30000000-0000-0000-0000-000000000000'::uuid, 'admin@colegioejemplo.edu.co',              'Coordinación Académica', '1000000000', '+57 310 230 3897', 'admin',    false),
        ('30000000-0000-0000-0000-000000000001'::uuid, 'alejandro.ramirez@colegioejemplo.edu.co',  'Alejandro Ramírez',      '1001001001', '+57 310 100 1001', 'teacher',  false),
        ('30000000-0000-0000-0000-000000000002'::uuid, 'juliana.castro@colegioejemplo.edu.co',     'Juliana Castro',         '1001001002', '+57 310 100 1002', 'teacher',  false),
        ('30000000-0000-0000-0000-000000000003'::uuid, 'felipe.torres@colegioejemplo.edu.co',      'Felipe Torres',          '1001001003', '+57 310 100 1003', 'teacher',  false),
        ('30000000-0000-0000-0000-000000000004'::uuid, 'laura.mendoza@colegioejemplo.edu.co',      'Laura Mendoza',          '1001001004', '+57 310 100 1004', 'teacher',  false),
        ('30000000-0000-0000-0000-000000000005'::uuid, 'ricardo.suarez@colegioejemplo.edu.co',     'Ricardo Suárez',         '1001001005', '+57 310 100 1005', 'teacher',  false),
        ('30000000-0000-0000-0000-000000000016'::uuid, 'camila.ospina@colegioejemplo.edu.co',      'Camila Ospina',          '1001001006', '+57 310 100 1006', 'teacher',  false),
        ('30000000-0000-0000-0000-000000000006'::uuid, 'patricia.rodriguez@colegioejemplo.edu.co', 'Patricia Rodríguez',     '1002002001', '+57 310 200 2001', 'guardian', false),
        ('30000000-0000-0000-0000-000000000007'::uuid, 'mauricio.lopez@colegioejemplo.edu.co',     'Mauricio López',         '1002002002', '+57 310 200 2002', 'guardian', false),
        ('30000000-0000-0000-0000-000000000008'::uuid, 'adriana.martinez@colegioejemplo.edu.co',   'Adriana Martínez',       '1002002003', '+57 310 200 2003', 'guardian', false),
        ('30000000-0000-0000-0000-000000000009'::uuid, 'carmen.herrera@colegioejemplo.edu.co',     'Carmen Herrera',         '1002002004', '+57 310 200 2004', 'guardian', false),
        ('30000000-0000-0000-0000-000000000012'::uuid, 'roberto.gomez@colegioejemplo.edu.co',      'Roberto Gómez',          '1002002007', '+57 310 200 2007', 'guardian', false),
        ('30000000-0000-0000-0000-000000000013'::uuid, 'teresa.vargas@colegioejemplo.edu.co',      'Teresa Vargas',          '1002002008', '+57 310 200 2008', 'guardian', false),
        ('30000000-0000-0000-0000-000000000014'::uuid, 'beatriz.restrepo@colegioejemplo.edu.co',   'Beatriz Restrepo',       '1002002009', '+57 310 200 2009', 'guardian', false),
        ('30000000-0000-0000-0000-000000000015'::uuid, 'jose.perez@colegioejemplo.edu.co',         'José Pérez',             '1002002010', '+57 310 200 2010', 'guardian', false)
    ) as u(default_id, email, full_name, doc, phone, role_name, must_change)
  loop
    select id into v_uid from auth.users where lower(email) = lower(rec.email) limit 1;

    if v_uid is null then
      if exists (select 1 from auth.users where id = rec.default_id) then
        v_uid := gen_random_uuid();
      else
        v_uid := rec.default_id;
      end if;

      insert into auth.users (
        id, instance_id, aud, role, email, encrypted_password,
        email_confirmed_at, confirmation_token, recovery_token,
        email_change_token_new, email_change,
        raw_app_meta_data, raw_user_meta_data, is_super_admin,
        created_at, updated_at
      )
      values (
        v_uid,
        '00000000-0000-0000-0000-000000000000',
        'authenticated',
        'authenticated',
        lower(rec.email),
        crypt('PruebaNataly2026!', gen_salt('bf')),
        now(),
        '', '', '', '',
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('full_name', rec.full_name),
        false,
        now(),
        now()
      );
    else
      update auth.users
      set encrypted_password = crypt('PruebaNataly2026!', gen_salt('bf')),
          email_confirmed_at = coalesce(email_confirmed_at, now()),
          confirmation_token = coalesce(confirmation_token, ''),
          recovery_token = coalesce(recovery_token, ''),
          email_change_token_new = coalesce(email_change_token_new, ''),
          email_change = coalesce(email_change, ''),
          raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', rec.full_name),
          updated_at = now()
      where id = v_uid;
    end if;

    if not exists (select 1 from auth.identities where user_id = v_uid and provider = 'email') then
      insert into auth.identities (
        id, user_id, provider_id, identity_data, provider,
        last_sign_in_at, created_at, updated_at
      )
      values (
        gen_random_uuid(),
        v_uid,
        v_uid::text,
        jsonb_build_object('sub', v_uid::text, 'email', lower(rec.email)),
        'email',
        now(), now(), now()
      )
      on conflict do nothing;
    end if;

    insert into public.perfiles (id, full_name, email, must_change_password)
    values (v_uid, rec.full_name, lower(rec.email), rec.must_change)
    on conflict (id) do update
    set full_name = excluded.full_name,
        email = excluded.email,
        must_change_password = excluded.must_change_password;

    if rec.role_name = 'admin' then
      insert into public.perfiles_administradores (id, document_number, phone)
      values (
        v_uid,
        case when exists (select 1 from public.perfiles_administradores where document_number = rec.doc and id <> v_uid) then null else rec.doc end,
        rec.phone
      )
      on conflict (id) do update set phone = excluded.phone;
    elsif rec.role_name = 'teacher' then
      insert into public.perfiles_profesores (id, document_number, phone)
      values (
        v_uid,
        case when exists (select 1 from public.perfiles_profesores where document_number = rec.doc and id <> v_uid) then null else rec.doc end,
        rec.phone
      )
      on conflict (id) do update set phone = excluded.phone;
    else
      insert into public.perfiles_acudientes (id, document_number, phone)
      values (
        v_uid,
        case when exists (select 1 from public.perfiles_acudientes where document_number = rec.doc and id <> v_uid) then null else rec.doc end,
        rec.phone
      )
      on conflict (id) do update set phone = excluded.phone;
    end if;
  end loop;

  select id into v_admin          from public.perfiles where lower(email) = 'admin@colegioejemplo.edu.co';
  select id into v_prof_alejandro from public.perfiles where lower(email) = 'alejandro.ramirez@colegioejemplo.edu.co';
  select id into v_prof_juliana   from public.perfiles where lower(email) = 'juliana.castro@colegioejemplo.edu.co';
  select id into v_prof_felipe    from public.perfiles where lower(email) = 'felipe.torres@colegioejemplo.edu.co';
  select id into v_prof_laura     from public.perfiles where lower(email) = 'laura.mendoza@colegioejemplo.edu.co';
  select id into v_prof_ricardo   from public.perfiles where lower(email) = 'ricardo.suarez@colegioejemplo.edu.co';
  select id into v_prof_camila    from public.perfiles where lower(email) = 'camila.ospina@colegioejemplo.edu.co';

  select id into v_acud_patricia  from public.perfiles where lower(email) = 'patricia.rodriguez@colegioejemplo.edu.co';
  select id into v_acud_mauricio  from public.perfiles where lower(email) = 'mauricio.lopez@colegioejemplo.edu.co';
  select id into v_acud_adriana   from public.perfiles where lower(email) = 'adriana.martinez@colegioejemplo.edu.co';
  select id into v_acud_carmen    from public.perfiles where lower(email) = 'carmen.herrera@colegioejemplo.edu.co';
  select id into v_acud_roberto   from public.perfiles where lower(email) = 'roberto.gomez@colegioejemplo.edu.co';
  select id into v_acud_teresa    from public.perfiles where lower(email) = 'teresa.vargas@colegioejemplo.edu.co';
  select id into v_acud_beatriz   from public.perfiles where lower(email) = 'beatriz.restrepo@colegioejemplo.edu.co';
  select id into v_acud_jose      from public.perfiles where lower(email) = 'jose.perez@colegioejemplo.edu.co';

  -- ============================================================================
  -- 6. CURSOS (Con directores de grupo y receso escolar en schedule_config)
  -- ============================================================================
  insert into public.cursos (grado_id, section, salon_id, director_id, schedule_config)
  values (v_grado_6, 'A', v_salon_101, v_prof_camila, '{"startHour":"07:00","totalSlots":6,"breaks":[{"slotIndex":2,"duration":20}]}'::jsonb)
  on conflict (grado_id, section) do update
  set salon_id = excluded.salon_id,
      director_id = excluded.director_id,
      schedule_config = excluded.schedule_config
  returning id into v_curso_6a;

  insert into public.cursos (grado_id, section, salon_id, director_id, schedule_config)
  values (v_grado_7, 'A', v_salon_102, v_prof_alejandro, '{"startHour":"07:00","totalSlots":6,"breaks":[{"slotIndex":2,"duration":20}]}'::jsonb)
  on conflict (grado_id, section) do update
  set salon_id = excluded.salon_id,
      director_id = excluded.director_id,
      schedule_config = excluded.schedule_config
  returning id into v_curso_7a;

  insert into public.cursos (grado_id, section, salon_id, director_id, schedule_config)
  values (v_grado_7, 'B', v_salon_104, v_prof_juliana, '{"startHour":"07:00","totalSlots":6,"breaks":[{"slotIndex":2,"duration":20}]}'::jsonb)
  on conflict (grado_id, section) do update
  set salon_id = excluded.salon_id,
      director_id = excluded.director_id,
      schedule_config = excluded.schedule_config
  returning id into v_curso_7b;

  insert into public.cursos (grado_id, section, salon_id, director_id, schedule_config)
  values (v_grado_8, 'A', v_salon_201, v_prof_felipe, '{"startHour":"07:00","totalSlots":6,"breaks":[{"slotIndex":2,"duration":20}]}'::jsonb)
  on conflict (grado_id, section) do update
  set salon_id = excluded.salon_id,
      director_id = excluded.director_id,
      schedule_config = excluded.schedule_config
  returning id into v_curso_8a;

  insert into public.cursos (grado_id, section, salon_id, director_id, schedule_config)
  values (v_grado_9, 'A', v_salon_203, v_prof_ricardo, '{"startHour":"07:00","totalSlots":6,"breaks":[{"slotIndex":2,"duration":20}]}'::jsonb)
  on conflict (grado_id, section) do update
  set salon_id = excluded.salon_id,
      director_id = excluded.director_id,
      schedule_config = excluded.schedule_config
  returning id into v_curso_9a;

  -- ============================================================================
  -- 7. ESPECIALIDADES DOCENTES (profesor_materias) Y CARGA ACADÉMICA (weekly_hours)
  -- ============================================================================
  insert into public.profesor_materias (teacher_id, subject_id)
  values
    (v_prof_alejandro, v_mat),
    (v_prof_juliana,   v_esp),
    (v_prof_felipe,    v_ing),
    (v_prof_camila,    v_nat),
    (v_prof_ricardo,   v_soc),
    (v_prof_laura,     v_eti)
  on conflict (teacher_id, subject_id) do nothing;

  insert into public.asignaciones_docentes (teacher_id, subject_id, class_group_id, academic_year, weekly_hours)
  values
    -- Séptimo A (18 horas/semana)
    (v_prof_alejandro, v_mat, v_curso_7a, v_year, 4),
    (v_prof_juliana,   v_esp, v_curso_7a, v_year, 4),
    (v_prof_felipe,    v_ing, v_curso_7a, v_year, 3),
    (v_prof_camila,    v_nat, v_curso_7a, v_year, 3),
    (v_prof_ricardo,   v_soc, v_curso_7a, v_year, 2),
    (v_prof_laura,     v_eti, v_curso_7a, v_year, 2),

    -- Sexto A (18 horas/semana)
    (v_prof_alejandro, v_mat, v_curso_6a, v_year, 4),
    (v_prof_juliana,   v_esp, v_curso_6a, v_year, 4),
    (v_prof_felipe,    v_ing, v_curso_6a, v_year, 3),
    (v_prof_camila,    v_nat, v_curso_6a, v_year, 3),
    (v_prof_ricardo,   v_soc, v_curso_6a, v_year, 2),
    (v_prof_laura,     v_eti, v_curso_6a, v_year, 2),

    -- Séptimo B (Listo para probar el botón "Generar automáticamente" en Rust/WASM)
    (v_prof_alejandro, v_mat, v_curso_7b, v_year, 4),
    (v_prof_juliana,   v_esp, v_curso_7b, v_year, 4),
    (v_prof_felipe,    v_ing, v_curso_7b, v_year, 3),
    (v_prof_camila,    v_nat, v_curso_7b, v_year, 3),
    (v_prof_ricardo,   v_soc, v_curso_7b, v_year, 2),
    (v_prof_laura,     v_eti, v_curso_7b, v_year, 2),

    -- Octavo A
    (v_prof_alejandro, v_mat, v_curso_8a, v_year, 4),
    (v_prof_juliana,   v_esp, v_curso_8a, v_year, 3),
    (v_prof_ricardo,   v_soc, v_curso_8a, v_year, 3)
  on conflict (class_group_id, subject_id) do update
  set teacher_id = excluded.teacher_id,
      academic_year = excluded.academic_year,
      weekly_hours = excluded.weekly_hours;

  -- ============================================================================
  -- 8. ESTUDIANTES (12 alumnos en total; 5 en 7°A y 3 en 6°A para verificar Ranking)
  --    Búsqueda previa por código o documento para evitar choques con seeds previos.
  -- ============================================================================
  for rec in
    select *
    from (
      values
        ('María José Rodríguez', '1101001001', 'COL-7A-001', v_curso_7a, v_acud_patricia),
        ('Sofía Gómez',          '1102001011', 'COL-7A-003', v_curso_7a, v_acud_roberto),
        ('Juan Sebastián López', '1101001002', 'COL-7A-002', v_curso_7a, v_acud_mauricio),
        ('Mateo Vargas',         '1102001012', 'COL-7A-004', v_curso_7a, v_acud_teresa),
        ('Lucía Pérez',          '1102001013', 'COL-7A-005', v_curso_7a, v_acud_jose),
        ('Valeria Martínez',     '1102001014', 'COL-6A-001', v_curso_6a, v_acud_adriana),
        ('Tomás Rodríguez',      '1102001015', 'COL-6A-002', v_curso_6a, v_acud_patricia),
        ('Samuel Restrepo',      '1102001016', 'COL-6A-003', v_curso_6a, v_acud_beatriz),
        ('Nicolás Herrera',      '1102001017', 'COL-7B-010', v_curso_7b, v_acud_carmen),
        ('Gabriela Herrera',     '1102001018', 'COL-7B-011', v_curso_7b, v_acud_carmen),
        ('Daniel Gómez',         '1102001019', 'COL-8A-010', v_curso_8a, v_acud_roberto),
        ('Camilo Restrepo',      '1102001020', 'COL-8A-011', v_curso_8a, v_acud_beatriz)
    ) as st(full_name, doc, code, course_id, guard_id)
  loop
    select id into v_uid
    from public.estudiantes
    where student_code = rec.code or document_number = rec.doc
    limit 1;

    if v_uid is null then
      insert into public.estudiantes (full_name, document_number, student_code, class_group_id, guardian_id, status)
      values (rec.full_name, rec.doc, rec.code, rec.course_id, rec.guard_id, 'active');
    else
      update public.estudiantes
      set full_name = rec.full_name,
          class_group_id = rec.course_id,
          guardian_id = rec.guard_id,
          status = 'active'
      where id = v_uid;
    end if;
  end loop;

  select id into v_est_maria_7a   from public.estudiantes where student_code = 'COL-7A-001' or document_number = '1101001001' limit 1;
  select id into v_est_sofia_7a   from public.estudiantes where student_code = 'COL-7A-003' or document_number = '1102001011' limit 1;
  select id into v_est_juan_7a    from public.estudiantes where student_code = 'COL-7A-002' or document_number = '1101001002' limit 1;
  select id into v_est_mateo_7a   from public.estudiantes where student_code = 'COL-7A-004' or document_number = '1102001012' limit 1;
  select id into v_est_lucia_7a   from public.estudiantes where student_code = 'COL-7A-005' or document_number = '1102001013' limit 1;

  select id into v_est_valeria_6a from public.estudiantes where student_code = 'COL-6A-001' or document_number = '1102001014' limit 1;
  select id into v_est_tomas_6a   from public.estudiantes where student_code = 'COL-6A-002' or document_number = '1102001015' limit 1;
  select id into v_est_samuel_6a  from public.estudiantes where student_code = 'COL-6A-003' or document_number = '1102001016' limit 1;

  select id into v_est_nicolas_7b  from public.estudiantes where student_code = 'COL-7B-010' or document_number = '1102001017' limit 1;
  select id into v_est_gabriela_7b from public.estudiantes where student_code = 'COL-7B-011' or document_number = '1102001018' limit 1;
  select id into v_est_daniel_8a   from public.estudiantes where student_code = 'COL-8A-010' or document_number = '1102001019' limit 1;
  select id into v_est_camilo_8a   from public.estudiantes where student_code = 'COL-8A-011' or document_number = '1102001020' limit 1;

  -- ============================================================================
  -- 9. HORARIOS SEMANALES SIN CRUCES (7°A completo + 6°A base; 7°B libre para probar auto-generador)
  -- ============================================================================
  delete from public.horarios
  where id::text like '88000000-0000-0000-0000-%';

  insert into public.horarios (id, class_group_id, subject_id, teacher_id, day_of_week, start_time, end_time, topic, is_break, label)
  values
    -- Lunes 7°A
    ('88000000-0000-0000-0000-000000000001', v_curso_7a, v_mat, v_prof_alejandro, 1, '07:00', '08:00', 'Álgebra lineal', false, null),
    ('88000000-0000-0000-0000-000000000002', v_curso_7a, v_esp, v_prof_juliana,   1, '08:00', '09:00', 'Comprensión lectora', false, null),
    ('88000000-0000-0000-0000-000000000003', v_curso_7a, v_ing, v_prof_felipe,    1, '09:20', '10:00', 'Reading & Vocabulary', false, null),
    ('88000000-0000-0000-0000-000000000004', v_curso_7a, v_nat, v_prof_camila,    1, '10:00', '11:00', 'Biología celular', false, null),
    -- Martes 7°A
    ('88000000-0000-0000-0000-000000000005', v_curso_7a, v_esp, v_prof_juliana,   2, '07:00', '08:00', 'Gramática y redacción', false, null),
    ('88000000-0000-0000-0000-000000000006', v_curso_7a, v_mat, v_prof_alejandro, 2, '08:00', '09:00', 'Ecuaciones de primer grado', false, null),
    ('88000000-0000-0000-0000-000000000007', v_curso_7a, v_soc, v_prof_ricardo,   2, '09:20', '10:00', 'Geografía de Colombia', false, null),
    ('88000000-0000-0000-0000-000000000008', v_curso_7a, v_eti, v_prof_laura,     2, '10:00', '11:00', 'Convivencia ciudadana', false, null),
    -- Miércoles 7°A
    ('88000000-0000-0000-0000-000000000009', v_curso_7a, v_ing, v_prof_felipe,    3, '07:00', '08:00', 'Speaking lab', false, null),
    ('88000000-0000-0000-0000-000000000010', v_curso_7a, v_nat, v_prof_camila,    3, '08:00', '09:00', 'Ecosistemas estratégicos', false, null),
    ('88000000-0000-0000-0000-000000000011', v_curso_7a, v_mat, v_prof_alejandro, 3, '09:20', '10:00', 'Geometría y ángulos', false, null),
    ('88000000-0000-0000-0000-000000000012', v_curso_7a, v_esp, v_prof_juliana,   3, '10:00', '11:00', 'Literatura latinoamericana', false, null),
    -- Jueves 7°A
    ('88000000-0000-0000-0000-000000000013', v_curso_7a, v_soc, v_prof_ricardo,   4, '07:00', '08:00', 'Historia moderna', false, null),
    ('88000000-0000-0000-0000-000000000014', v_curso_7a, v_ing, v_prof_felipe,    4, '08:00', '09:00', 'Listening comprehension', false, null),
    ('88000000-0000-0000-0000-000000000015', v_curso_7a, v_nat, v_prof_camila,    4, '09:20', '10:00', 'Práctica de laboratorio', false, null),
    -- Viernes 7°A
    ('88000000-0000-0000-0000-000000000016', v_curso_7a, v_mat, v_prof_alejandro, 5, '07:00', '08:00', 'Estadística descriptiva', false, null),
    ('88000000-0000-0000-0000-000000000017', v_curso_7a, v_esp, v_prof_juliana,   5, '08:00', '09:00', 'Debate y oratoria', false, null),
    ('88000000-0000-0000-0000-000000000018', v_curso_7a, v_eti, v_prof_laura,     5, '09:20', '10:00', 'Proyecto de vida', false, null),

    -- Horario parcial en 6°A (sin chocar con los docentes en 7°A)
    ('88000000-0000-0000-0000-000000000019', v_curso_6a, v_nat, v_prof_camila,    1, '07:00', '08:00', 'Seres vivos', false, null),
    ('88000000-0000-0000-0000-000000000020', v_curso_6a, v_mat, v_prof_alejandro, 1, '08:00', '09:00', 'Fracciones y decimales', false, null),
    ('88000000-0000-0000-0000-000000000021', v_curso_6a, v_esp, v_prof_juliana,   2, '08:00', '09:00', 'Mito y leyenda', false, null),
    ('88000000-0000-0000-0000-000000000022', v_curso_6a, v_ing, v_prof_felipe,    3, '08:00', '09:00', 'Present simple', false, null),
    ('88000000-0000-0000-0000-000000000023', v_curso_6a, v_soc, v_prof_ricardo,   4, '08:00', '09:00', 'Civilizaciones antiguas', false, null),
    ('88000000-0000-0000-0000-000000000024', v_curso_6a, v_eti, v_prof_laura,     5, '08:00', '09:00', 'Respeto y empatía', false, null)
  on conflict (id) do nothing;

  -- ============================================================================
  -- 10. TAREAS EN LOS 4 PERÍODOS ACADÉMICOS (P1, P2, P3, P4) + 1 TAREA PENDIENTE
  -- ============================================================================
  insert into public.tareas (id, title, description, subject_id, class_group_id, teacher_id, assigned_at, due_date, status)
  values
    -- Séptimo A — Periodo 1 (Feb - Mar)
    ('71000000-0000-0000-0000-000000000001', 'Taller P1: Números Enteros y Potenciación', 'Ejercicios prácticos de operaciones combinadas.', v_mat, v_curso_7a, v_prof_alejandro, make_date(v_year, 2, 10), make_date(v_year, 2, 18), 'notified'),
    ('71000000-0000-0000-0000-000000000002', 'Ensayo P1: Narrativa Colombiana', 'Análisis literario de cuentos cortos.', v_esp, v_curso_7a, v_prof_juliana, make_date(v_year, 2, 14), make_date(v_year, 2, 24), 'notified'),
    ('71000000-0000-0000-0000-000000000003', 'Quiz P1: Simple Present & Routines', 'Evaluación escrita y oral de rutinas diarias.', v_ing, v_curso_7a, v_prof_felipe, make_date(v_year, 3, 2), make_date(v_year, 3, 10), 'notified'),
    ('71000000-0000-0000-0000-000000000004', 'Laboratorio P1: La Célula y Organelos', 'Informe ilustrado de observación en microscopio.', v_nat, v_curso_7a, v_prof_camila, make_date(v_year, 3, 12), make_date(v_year, 3, 20), 'notified'),
    ('71000000-0000-0000-0000-000000000005', 'Mapa Conceptual P1: Relieve e Hidrografía', 'Cartografía básica de las regiones naturales.', v_soc, v_curso_7a, v_prof_ricardo, make_date(v_year, 3, 18), make_date(v_year, 3, 26), 'notified'),
    ('71000000-0000-0000-0000-000000000006', 'Reflexión P1: Acuerdos de Convivencia', 'Construcción colectiva del pacto de aula.', v_eti, v_curso_7a, v_prof_laura, make_date(v_year, 3, 22), make_date(v_year, 3, 30), 'notified'),

    -- Séptimo A — Periodo 2 (Abr - Jun)
    ('72000000-0000-0000-0000-000000000001', 'Parcial P2: Ecuaciones Lineales', 'Resolución de problemas con ecuaciones de una incógnita.', v_mat, v_curso_7a, v_prof_alejandro, make_date(v_year, 4, 20), make_date(v_year, 5, 4), 'notified'),
    ('72000000-0000-0000-0000-000000000002', 'Exposición P2: Poesía y Figuras Literarias', 'Presentación oral con ejemplos de metáfora y símil.', v_esp, v_curso_7a, v_prof_juliana, make_date(v_year, 5, 5), make_date(v_year, 5, 15), 'notified'),
    ('72000000-0000-0000-0000-000000000003', 'Project P2: My Hometown Guide', 'Folleto turístico en inglés sobre Melgar.', v_ing, v_curso_7a, v_prof_felipe, make_date(v_year, 5, 18), make_date(v_year, 5, 28), 'notified'),
    ('72000000-0000-0000-0000-000000000004', 'Informe P2: Sistemas del Cuerpo Humano', 'Maqueta funcional del sistema circulatorio.', v_nat, v_curso_7a, v_prof_camila, make_date(v_year, 6, 1), make_date(v_year, 6, 10), 'notified'),
    ('72000000-0000-0000-0000-000000000005', 'Ensayo P2: Edad Media y Renacimiento', 'Comparativa histórica de transformaciones culturales.', v_soc, v_curso_7a, v_prof_ricardo, make_date(v_year, 6, 8), make_date(v_year, 6, 16), 'notified'),
    ('72000000-0000-0000-0000-000000000006', 'Taller P2: Resolución Pacífica de Conflictos', 'Estudio de casos cotidianos en el colegio.', v_eti, v_curso_7a, v_prof_laura, make_date(v_year, 6, 12), make_date(v_year, 6, 20), 'notified'),

    -- Séptimo A — Periodo 3 (Jul - Sep)
    ('73000000-0000-0000-0000-000000000001', 'Taller P3: Proporcionalidad y Regla de Tres', 'Problemas aplicados de porcentajes y escalas.', v_mat, v_curso_7a, v_prof_alejandro, make_date(v_year, 7, 15), make_date(v_year, 7, 28), 'notified'),
    ('73000000-0000-0000-0000-000000000002', 'Crónica P3: Periodismo Escolar', 'Redacción de una crónica sobre la feria cultural.', v_esp, v_curso_7a, v_prof_juliana, make_date(v_year, 8, 2), make_date(v_year, 8, 14), 'notified'),
    ('73000000-0000-0000-0000-000000000003', 'Listening Test P3: Past Events', 'Comprensión auditiva en pasado simple.', v_ing, v_curso_7a, v_prof_felipe, make_date(v_year, 8, 18), make_date(v_year, 8, 27), 'notified'),
    ('73000000-0000-0000-0000-000000000004', 'Feria Científica P3: Mezclas y Reacciones', 'Demostración experimental de separación de mezclas.', v_nat, v_curso_7a, v_prof_camila, make_date(v_year, 9, 1), make_date(v_year, 9, 10), 'notified'),
    ('73000000-0000-0000-0000-000000000005', 'Debate P3: Derechos Humanos y Constitución', 'Participación argumentada en mesa redonda.', v_soc, v_curso_7a, v_prof_ricardo, make_date(v_year, 9, 5), make_date(v_year, 9, 14), 'notified'),
    ('73000000-0000-0000-0000-000000000006', ' Diario P3: Empatía y Liderazgo Positivo', 'Bitácora personal de trabajo colaborativo.', v_eti, v_curso_7a, v_prof_laura, make_date(v_year, 9, 8), make_date(v_year, 9, 18), 'notified'),

    -- Séptimo A — Periodo 4 (Oct - Nov) + 1 Pendiente de calificar
    ('74000000-0000-0000-0000-000000000001', 'Evaluación Final P4: Geometría y Estadística', 'Prueba integradora de áreas, volúmenes y promedios.', v_mat, v_curso_7a, v_prof_alejandro, make_date(v_year, 10, 5), make_date(v_year, 10, 18), 'notified'),
    ('74000000-0000-0000-0000-000000000002', 'Ensayo Final P4: Argumentación Crítica', 'Texto argumentativo con fuentes citadas.', v_esp, v_curso_7a, v_prof_juliana, make_date(v_year, 10, 12), make_date(v_year, 10, 24), 'notified'),
    ('74000000-0000-0000-0000-000000000003', 'Oral Exam P4: Future Plans', 'Entrevista breve en inglés usando going to y will.', v_ing, v_curso_7a, v_prof_felipe, make_date(v_year, 10, 20), make_date(v_year, 11, 2), 'notified'),
    ('74000000-0000-0000-0000-000000000004', 'Proyecto Ambiental P4: Huerta y Reciclaje', 'Informe final de impacto ambiental escolar.', v_nat, v_curso_7a, v_prof_camila, make_date(v_year, 11, 1), make_date(v_year, 11, 12), 'notified'),
    ('74000000-0000-0000-0000-000000000005', 'Ponencia P4: Economía y Desarrollo Regional', 'Análisis del desarrollo turístico y agrícola del Tolima.', v_soc, v_curso_7a, v_prof_ricardo, make_date(v_year, 11, 5), make_date(v_year, 11, 16), 'notified'),
    ('74000000-0000-0000-0000-000000000006', 'Autoevaluación P4: Compromiso Ético Anual', 'Balance reflexivo de metas personales y grupales.', v_eti, v_curso_7a, v_prof_laura, make_date(v_year, 11, 10), make_date(v_year, 11, 20), 'notified'),
    ('74000000-0000-0000-0000-000000000007', 'Guía de Repaso Bimestral (Pendiente)', 'Actividad complementaria de cierre de año.', v_mat, v_curso_7a, v_prof_alejandro, now(), (current_date + 5), 'pending'),

    -- Sexto A — Tareas en los 4 períodos para Tomás Rodríguez y sus compañeros
    ('76000000-0000-0000-0000-000000000001', 'Taller P1: Fracciones Equivalentes', 'Guía ilustrada de fracciones.', v_mat, v_curso_6a, v_prof_alejandro, make_date(v_year, 2, 20), make_date(v_year, 3, 1), 'notified'),
    ('76000000-0000-0000-0000-000000000002', 'Taller P2: Números Decimales', 'Operaciones con decimales en situaciones reales.', v_mat, v_curso_6a, v_prof_alejandro, make_date(v_year, 5, 10), make_date(v_year, 5, 20), 'notified'),
    ('76000000-0000-0000-0000-000000000003', 'Taller P3: Perímetros y Polígonos', 'Construcción con regla y compás.', v_mat, v_curso_6a, v_prof_alejandro, make_date(v_year, 8, 10), make_date(v_year, 8, 22), 'notified'),
    ('76000000-0000-0000-0000-000000000004', 'Evaluación P4: Estadística Básica', 'Tablas de frecuencia y diagramas de barras.', v_mat, v_curso_6a, v_prof_alejandro, make_date(v_year, 10, 15), make_date(v_year, 10, 28), 'notified'),
    ('76000000-0000-0000-0000-000000000005', 'Lectura P1: Mitos y Leyendas', 'Resumen creativo de leyendas del Tolima.', v_esp, v_curso_6a, v_prof_juliana, make_date(v_year, 3, 5), make_date(v_year, 3, 15), 'notified'),
    ('76000000-0000-0000-0000-000000000006', 'Cuento P2: Creación Narrativa', 'Escritura de cuento original.', v_esp, v_curso_6a, v_prof_juliana, make_date(v_year, 5, 22), make_date(v_year, 6, 4), 'notified'),
    ('76000000-0000-0000-0000-000000000007', 'Exposición P3: Género Lírico', 'Declamación poética en aula.', v_esp, v_curso_6a, v_prof_juliana, make_date(v_year, 8, 25), make_date(v_year, 9, 5), 'notified'),
    ('76000000-0000-0000-0000-000000000008', 'Informe P4: Teatro Escolar', 'Puesta en escena grupal.', v_esp, v_curso_6a, v_prof_juliana, make_date(v_year, 10, 28), make_date(v_year, 11, 10), 'notified')
  on conflict (id) do update
  set due_date = excluded.due_date,
      assigned_at = excluded.assigned_at,
      status = excluded.status;

  -- ============================================================================
  -- 11. CALIFICACIONES ESCALONADAS PARA VERIFICAR BOLETÍN Y RANKING PRIVADO
  --     En 7°A (5 alumnos):
  --       #1 María José Rodríguez (~4.78)
  --       #2 Sofía Gómez          (~4.45)
  --       #3 Juan Sebastián López (~3.95)
  --       #4 Mateo Vargas         (~3.45)
  --       #5 Lucía Pérez          (~2.95)
  -- ============================================================================
  insert into public.calificaciones (assignment_id, student_id, score, teacher_note, is_notified, notified_at, is_read, read_at)
  select
    t_id,
    s.student_id,
    round(least(5.0, greatest(1.0, s.base_score + t_delta))::numeric, 1),
    s.note_txt,
    true,
    now() - interval '2 days',
    -- Dejar la primera nota de P4 de María José sin confirmar lectura para probar el botón de firma/aceptación
    case when s.student_id = v_est_maria_7a and t_id = '74000000-0000-0000-0000-000000000001'::uuid then false else true end,
    case when s.student_id = v_est_maria_7a and t_id = '74000000-0000-0000-0000-000000000001'::uuid then null else now() - interval '1 day' end
  from (
    values
      ('71000000-0000-0000-0000-000000000001'::uuid,  0.0::numeric),
      ('71000000-0000-0000-0000-000000000002'::uuid, -0.1::numeric),
      ('71000000-0000-0000-0000-000000000003'::uuid,  0.1::numeric),
      ('71000000-0000-0000-0000-000000000004'::uuid,  0.0::numeric),
      ('71000000-0000-0000-0000-000000000005'::uuid, -0.1::numeric),
      ('71000000-0000-0000-0000-000000000006'::uuid,  0.2::numeric),
      ('72000000-0000-0000-0000-000000000001'::uuid,  0.1::numeric),
      ('72000000-0000-0000-0000-000000000002'::uuid,  0.0::numeric),
      ('72000000-0000-0000-0000-000000000003'::uuid, -0.1::numeric),
      ('72000000-0000-0000-0000-000000000004'::uuid,  0.1::numeric),
      ('72000000-0000-0000-0000-000000000005'::uuid,  0.0::numeric),
      ('72000000-0000-0000-0000-000000000006'::uuid,  0.1::numeric),
      ('73000000-0000-0000-0000-000000000001'::uuid,  0.0::numeric),
      ('73000000-0000-0000-0000-000000000002'::uuid,  0.1::numeric),
      ('73000000-0000-0000-0000-000000000003'::uuid,  0.0::numeric),
      ('73000000-0000-0000-0000-000000000004'::uuid, -0.1::numeric),
      ('73000000-0000-0000-0000-000000000005'::uuid,  0.1::numeric),
      ('73000000-0000-0000-0000-000000000006'::uuid,  0.2::numeric),
      ('74000000-0000-0000-0000-000000000001'::uuid,  0.1::numeric),
      ('74000000-0000-0000-0000-000000000002'::uuid,  0.0::numeric),
      ('74000000-0000-0000-0000-000000000003'::uuid,  0.1::numeric),
      ('74000000-0000-0000-0000-000000000004'::uuid,  0.0::numeric),
      ('74000000-0000-0000-0000-000000000005'::uuid,  0.1::numeric),
      ('74000000-0000-0000-0000-000000000006'::uuid,  0.2::numeric)
  ) as tasks_7a(t_id, t_delta)
  cross join (
    values
      (v_est_maria_7a, 4.7::numeric, 'Desempeño sobresaliente y liderazgo académico.'),
      (v_est_sofia_7a, 4.4::numeric, 'Muy buen dominio conceptual y participación.'),
      (v_est_juan_7a,  3.9::numeric, 'Buen proceso; seguir fortaleciendo sustentación escrita.'),
      (v_est_mateo_7a, 3.4::numeric, 'Cumple los objetivos básicos; reforzar práctica en casa.'),
      (v_est_lucia_7a, 2.9::numeric, 'Requiere plan de refuerzo y acompañamiento continuo.')
  ) as s(student_id, base_score, note_txt)
  on conflict (assignment_id, student_id) do update
  set score = excluded.score,
      teacher_note = excluded.teacher_note,
      is_notified = excluded.is_notified;

  -- Calificaciones en 6°A (3 alumnos: #1 Valeria ~4.8, #2 Tomás Rodríguez ~4.2, #3 Samuel ~3.6)
  insert into public.calificaciones (assignment_id, student_id, score, teacher_note, is_notified, notified_at, is_read, read_at)
  select
    t_id,
    s.student_id,
    round((s.base_score + t_delta)::numeric, 1),
    s.note_txt,
    true,
    now() - interval '3 days',
    true,
    now() - interval '2 days'
  from (
    values
      ('76000000-0000-0000-0000-000000000001'::uuid,  0.0::numeric),
      ('76000000-0000-0000-0000-000000000002'::uuid,  0.1::numeric),
      ('76000000-0000-0000-0000-000000000003'::uuid, -0.1::numeric),
      ('76000000-0000-0000-0000-000000000004'::uuid,  0.1::numeric),
      ('76000000-0000-0000-0000-000000000005'::uuid,  0.0::numeric),
      ('76000000-0000-0000-0000-000000000006'::uuid,  0.1::numeric),
      ('76000000-0000-0000-0000-000000000007'::uuid,  0.0::numeric),
      ('76000000-0000-0000-0000-000000000008'::uuid,  0.1::numeric)
  ) as tasks_6a(t_id, t_delta)
  cross join (
    values
      (v_est_valeria_6a, 4.7::numeric, 'Excelente dedicación en todas las actividades.'),
      (v_est_tomas_6a,   4.2::numeric, 'Buen rendimiento constante durante los cuatro períodos.'),
      (v_est_samuel_6a,  3.5::numeric, 'Avance satisfactorio; cuidar ortografía y orden.')
  ) as s(student_id, base_score, note_txt)
  on conflict (assignment_id, student_id) do update
  set score = excluded.score,
      teacher_note = excluded.teacher_note,
      is_notified = excluded.is_notified;

  -- ============================================================================
  -- 12. ASISTENCIAS (Para conteo real de AUSENCIAS y TARDÍAS en Boletín y Calendario)
  -- ============================================================================
  insert into public.asistencias (student_id, class_group_id, subject_id, teacher_id, date, status, note)
  values
    -- María José Rodríguez (7°A): 1 ausencia, 2 tardías, 1 justificada, varios presentes
    (v_est_maria_7a, v_curso_7a, v_mat, v_prof_alejandro, current_date,     'presente',    'Asistencia puntual'),
    (v_est_maria_7a, v_curso_7a, v_esp, v_prof_juliana,   current_date - 1, 'presente',    null),
    (v_est_maria_7a, v_curso_7a, v_ing, v_prof_felipe,    current_date - 2, 'tardanza',    'Ingreso 10 minutos tarde por lluvia fuerte'),
    (v_est_maria_7a, v_curso_7a, v_nat, v_prof_camila,    current_date - 3, 'presente',    null),
    (v_est_maria_7a, v_curso_7a, v_mat, v_prof_alejandro, current_date - 4, 'ausente',     'Control odontológico programado'),
    (v_est_maria_7a, v_curso_7a, v_soc, v_prof_ricardo,   current_date - 5, 'tardanza',    'Retraso en ruta escolar'),
    (v_est_maria_7a, v_curso_7a, v_eti, v_prof_laura,     current_date - 6, 'justificada', 'Soporte médico entregado en coordinación'),

    -- Tomás Rodríguez (6°A): 0 ausencias, 1 tardía
    (v_est_tomas_6a, v_curso_6a, v_mat, v_prof_alejandro, current_date,     'presente', null),
    (v_est_tomas_6a, v_curso_6a, v_esp, v_prof_juliana,   current_date - 1, 'tardanza', 'Llegada 8 min después del timbre'),
    (v_est_tomas_6a, v_curso_6a, v_ing, v_prof_felipe,    current_date - 2, 'presente', null),

    -- Juan Sebastián López (7°A): 2 ausencias, 1 tardía
    (v_est_juan_7a,  v_curso_7a, v_mat, v_prof_alejandro, current_date,     'presente', null),
    (v_est_juan_7a,  v_curso_7a, v_mat, v_prof_alejandro, current_date - 2, 'ausente',  'Inasistencia sin soporte previo'),
    (v_est_juan_7a,  v_curso_7a, v_esp, v_prof_juliana,   current_date - 3, 'ausente',  'Malestar general reportado'),
    (v_est_juan_7a,  v_curso_7a, v_ing, v_prof_felipe,    current_date - 4, 'tardanza', 'Llegada tarde primera hora')
  on conflict (student_id, class_group_id, subject_id, date) do update
  set status = excluded.status,
      note = excluded.note;

  -- ============================================================================
  -- 13. APELACIONES DE CALIFICACIONES (1 activa para Docente + 1 resuelta para Acudiente)
  -- ============================================================================
  if to_regclass('public.apelaciones_calificaciones') is not null then
    insert into public.apelaciones_calificaciones (
      assignment_id, student_id, guardian_id, teacher_id,
      subject_id, class_group_id, reason, status, teacher_response
    )
    values
      -- Apelación EN_REVISION para que el profesor Alejandro Ramírez la vea y resuelva en su panel
      (
        '73000000-0000-0000-0000-000000000001',
        v_est_juan_7a,
        v_acud_mauricio,
        v_prof_alejandro,
        v_mat,
        v_curso_7a,
        'Solicito amablemente revisar el punto 4 del taller de proporcionalidad, ya que Juan Sebastián adjuntó el procedimiento en el reverso de la hoja.',
        'EN_REVISION',
        null
      ),
      -- Apelación ya aceptada para que Patricia Rodríguez pueda inspeccionar la resolución docente
      (
        '72000000-0000-0000-0000-000000000001',
        v_est_maria_7a,
        v_acud_patricia,
        v_prof_alejandro,
        v_mat,
        v_curso_7a,
        'Agradecemos verificar la suma total de puntos en el ejercicio de aplicación lineal.',
        'REVISION_ACEPTADA',
        'Verificado el procedimiento completo; se ajustó la nota definitiva a 4.8. Felicitaciones por el orden.'
      )
    on conflict (assignment_id, student_id) do update
    set reason = excluded.reason,
        status = excluded.status,
        teacher_response = excluded.teacher_response,
        updated_at = now();
  end if;

  -- ============================================================================
  -- 14. NOTIFICACIONES ADICIONALES (Sin duplicar si se vuelve a correr)
  -- ============================================================================
  if not exists (
    select 1 from public.notificaciones
    where recipient_id = v_acud_patricia
      and title = 'Boletín Académico Disponible — Gimnasio Moderno Americano'
  ) then
    insert into public.notificaciones (recipient_id, student_id, assignment_id, title, message, is_read)
    values (
      v_acud_patricia,
      v_est_maria_7a,
      null,
      'Boletín Académico Disponible — Gimnasio Moderno Americano',
      'Ya puedes consultar y descargar en PDF el boletín consolidado de los 4 períodos desde el menú Boletín.',
      false
    );
  end if;

  -- ============================================================================
  -- 15. DISPOSITIVOS PUSH (Solo si la tabla de Fase 3 existe; inactivos de muestra)
  -- ============================================================================
  if to_regclass('public.dispositivos_push') is not null then
    insert into public.dispositivos_push (user_id, role, token, platform, enabled)
    values
      (v_acud_patricia,  'guardian', 'demo-fcm-token-guardian-patricia-001',  'android', false),
      (v_prof_alejandro, 'teacher',  'demo-fcm-token-teacher-alejandro-001', 'android', false)
    on conflict (token) do nothing;
  end if;
end
$$;

commit;
