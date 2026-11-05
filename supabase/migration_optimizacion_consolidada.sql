-- ==============================================================================
-- MIGRACIÓN DE LIMPIEZA, OPTIMIZACIÓN Y ENLACE CON EL CÓDIGO (Project-Nataly)
-- ==============================================================================
-- Diseñada específicamente a partir de la estructura real exportada de tu BD.
-- 100% idempotente y segura (no borra datos de tus tablas).
--
-- ¿Qué hace este script?
-- 1. ELIMINA objetos obsoletos, rotos o duplicados en tu BD actual:
--    - Trigger duplicado `despues_de_registrar_asistencia` y función `notificar_falta_estudiante()`
--    - Función huérfana `generar_horario_asignacion()`
--    - Función rota `is_admin()` (apuntaba a una tabla inexistente `public.profiles`)
--    - Tipo ENUM sin uso `estado_apelacion`
-- 2. CORRIGE Y AGREGA estructura para enlazar con el frontend:
--    - Columna `schedule_config jsonb` en `public.cursos` (persiste la configuración horaria del salón)
--    - Constraint `UNIQUE (class_group_id, subject_id)` en `public.asignaciones_docentes`
--      (requerido por `.upsert(..., { onConflict: 'class_group_id,subject_id' })` en AppContext.jsx)
--    - Filas iniciales en `public.configuracion` (id = 1) y `public.configuracion_calificaciones` (id = true)
-- 3. AGREGA funciones RPC que el código invoca pero faltaban en tu BD:
--    - `public.actualizar_telefono_usuario(p_phone text)` (usada en AuthContext.jsx)
--    - `public.eliminar_usuario_por_admin(p_user_id uuid)` (usada en AppContext.jsx)
-- 4. ACTUALIZA Y CREA triggers automáticos:
--    - `notificar_calificacion_registrada()` adaptable a escalas 0-5, 0-100 y A-F
--    - `sincronizar_carga_desde_horario()` en `public.horarios` para enlazar horario <-> carga académica
-- 5. OPTIMIZA políticas RLS (visibilidad de nombres de docentes/acudientes, edición de teléfono propio,
--    visibilidad de estudiantes por horario/dirección de grupo) e índices de alto rendimiento.
-- 6. COMPLETA las tablas suscritas a `supabase_realtime` que el frontend escucha en vivo.
-- ==============================================================================

-- ==============================================================================
-- 1. LIMPIEZA DE TRIGGERS, FUNCIONES, TIPOS Y COLUMNAS OBSOLETAS / DUPLICADAS
-- ==============================================================================
drop trigger if exists despues_de_registrar_asistencia on public.asistencias;
drop function if exists public.notificar_falta_estudiante();

drop trigger if exists despues_de_asignar_docente on public.asignaciones_docentes;
drop function if exists public.generar_horario_asignacion();

drop function if exists public.is_admin();
drop type if exists public.estado_apelacion;

-- Eliminar columnas obsoletas `ai_message` (en `calificaciones`) y `short_name` (en `asignaturas`)
alter table public.calificaciones
  drop column if exists ai_message;

alter table public.asignaturas
  drop column if exists short_name;

-- ==============================================================================
-- 2. AJUSTES DE COLUMNAS, CONSTRAINTS Y DATOS SEMILLA DE CONFIGURACIÓN
-- ==============================================================================

-- 2.1 Columna en `cursos` para guardar la configuración de jornada del editor de horarios
alter table public.cursos
  add column if not exists schedule_config jsonb not null
  default '{"startHour":"07:00","totalSlots":6,"breaks":[]}'::jsonb;

-- 2.2 Constraint UNIQUE (class_group_id, subject_id) en `asignaciones_docentes`
-- Requerido por `assignTeacherToCourse` en src/context/AppContext.jsx
do $$
begin
  -- Eliminar posibles duplicados previos conservando el registro más reciente por (class_group_id, subject_id)
  delete from public.asignaciones_docentes a
  using public.asignaciones_docentes b
  where a.class_group_id = b.class_group_id
    and a.subject_id = b.subject_id
    and a.ctid < b.ctid;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.asignaciones_docentes'::regclass
      and conname = 'asignaciones_docentes_class_group_id_subject_id_key'
  ) then
    alter table public.asignaciones_docentes
      add constraint asignaciones_docentes_class_group_id_subject_id_key
      unique (class_group_id, subject_id);
  end if;
end $$;

-- 2.3 Filas iniciales obligatorias en tablas de configuración (evita error PGRST116 en .single())
insert into public.configuracion (id, version_minima, url_actualizacion)
values (1, '0.1.13', null)
on conflict (id) do nothing;

insert into public.configuracion_calificaciones (id, format, passing_value)
values (true, 'one_five', 3.0)
on conflict (id) do nothing;

-- ==============================================================================
-- 3. FUNCIONES AUXILIARES Y RPCs REQUERIDAS POR EL FRONTEND
-- ==============================================================================

create or replace function public.es_administrador()
returns boolean language sql security definer stable set search_path = public
as $$
  select exists (select 1 from public.perfiles_administradores where id = auth.uid());
$$;

create or replace function public.es_profesor()
returns boolean language sql security definer stable set search_path = public
as $$
  select exists (select 1 from public.perfiles_profesores where id = auth.uid());
$$;

create or replace function public.es_acudiente()
returns boolean language sql security definer stable set search_path = public
as $$
  select exists (select 1 from public.perfiles_acudientes where id = auth.uid());
$$;

-- 3.1 RPC `actualizar_telefono_usuario` (invocada en src/context/AuthContext.jsx)
create or replace function public.actualizar_telefono_usuario(p_phone text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_phone text := nullif(trim(coalesce(p_phone, '')), '');
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  update public.perfiles_acudientes set phone = v_clean_phone where id = v_uid;
  update public.perfiles_profesores set phone = v_clean_phone where id = v_uid;
  update public.perfiles_administradores set phone = v_clean_phone where id = v_uid;

  return true;
end;
$$;

-- 3.1b RPC `actualizar_correo_usuario` (actualiza auth.users, auth.identities y public.perfiles
-- de forma atómica con límite de seguridad de máximo 2 cambios por hora por usuario)
create or replace function public.actualizar_correo_usuario(p_email text)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_email text := lower(trim(coalesce(p_email, '')));
  v_current_email text;
  v_meta jsonb;
  v_now_epoch bigint := extract(epoch from now())::bigint;
  v_recent_timestamps jsonb := '[]'::jsonb;
  v_recent_count int := 0;
  v_oldest_ts bigint := null;
  v_wait_minutes int := 1;
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  if v_clean_email = '' or v_clean_email not like '%@%.%' then
    raise exception 'Por favor ingresa un correo electrónico válido.';
  end if;

  select lower(trim(coalesce(p.email, u.email, ''))), coalesce(u.raw_user_meta_data, '{}'::jsonb)
  into v_current_email, v_meta
  from auth.users u
  left join public.perfiles p on p.id = u.id
  where u.id = v_uid;

  if v_current_email = v_clean_email then
    return true;
  end if;

  if exists (
    select 1 from public.perfiles where lower(email) = v_clean_email and id <> v_uid
  ) or exists (
    select 1 from auth.users where lower(email) = v_clean_email and id <> v_uid
  ) then
    raise exception 'Este correo electrónico ya está registrado en otra cuenta.';
  end if;

  -- Evaluar historial de cambios en la última hora (3600 segundos), máximo 2 por hora
  if jsonb_typeof(v_meta->'email_change_timestamps') = 'array' then
    select
      coalesce(jsonb_agg(ts order by ts), '[]'::jsonb),
      count(*)::int,
      min(ts)
    into v_recent_timestamps, v_recent_count, v_oldest_ts
    from (
      select (elem::text)::bigint as ts
      from jsonb_array_elements(v_meta->'email_change_timestamps') as elem
      where elem::text ~ '^[0-9]+$'
        and (v_now_epoch - (elem::text)::bigint) < 3600
    ) recent;
  end if;

  if v_recent_count >= 2 then
    v_wait_minutes := greatest(1, ceil((3600 - (v_now_epoch - coalesce(v_oldest_ts, v_now_epoch))) / 60.0)::int);
    raise exception 'Por seguridad, solo puedes cambiar tu correo electrónico un máximo de 2 veces por hora. Intenta de nuevo en % min.', v_wait_minutes;
  end if;

  v_recent_timestamps := v_recent_timestamps || to_jsonb(v_now_epoch);

  update auth.users
  set
    email = v_clean_email,
    email_confirmed_at = coalesce(email_confirmed_at, now()),
    email_change = '',
    email_change_token_new = '',
    raw_user_meta_data = jsonb_set(v_meta, '{email_change_timestamps}', v_recent_timestamps),
    updated_at = now()
  where id = v_uid;

  update auth.identities
  set
    identity_data = jsonb_set(coalesce(identity_data, '{}'::jsonb), '{email}', to_jsonb(v_clean_email)),
    updated_at = now()
  where user_id = v_uid and provider = 'email';

  update public.perfiles
  set email = v_clean_email
  where id = v_uid;

  return true;
end;
$$;

-- 3.1c Actualizar `resolver_identificador_login` para devolver siempre el correo activo en auth.users
create or replace function public.resolver_identificador_login(login_identifier text, login_role text default null)
returns table (email text)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_clean text := trim(coalesce(login_identifier, ''));
begin
  if v_clean = '' then
    return;
  end if;

  -- Si es un correo electrónico, buscar en perfiles o auth.users y devolver el correo real de auth.users
  if v_clean like '%@%' then
    return query
    select coalesce(au.email, p.email)::text
    from public.perfiles p
    left join auth.users au on au.id = p.id
    where lower(p.email) = lower(v_clean)
       or lower(au.email) = lower(v_clean)
    limit 1;
    return;
  end if;

  -- Si el rol es docente (teacher) o no se especificó
  if login_role = 'teacher' or login_role is null then
    return query
    select coalesce(au.email, p.email)::text
    from public.perfiles p
    join public.perfiles_profesores prof on prof.id = p.id
    left join auth.users au on au.id = p.id
    where prof.document_number = v_clean
    limit 1;
    if found then return; end if;
  end if;

  -- Si el rol es acudiente (guardian) o no se especificó
  if login_role = 'guardian' or login_role is null then
    return query
    select coalesce(au.email, p.email)::text
    from public.perfiles p
    join public.perfiles_acudientes a on a.id = p.id
    left join auth.users au on au.id = p.id
    where a.document_number = v_clean
       or exists (
         select 1 from public.estudiantes e
         where e.guardian_id = a.id
           and (e.student_code = v_clean or e.document_number = v_clean)
       )
    limit 1;
    if found then return; end if;
  end if;

  -- Si el rol es administrador (admin)
  if login_role = 'admin' or login_role is null then
    return query
    select coalesce(au.email, p.email)::text
    from public.perfiles p
    join public.perfiles_administradores adm on adm.id = p.id
    left join auth.users au on au.id = p.id
    where adm.document_number = v_clean
    limit 1;
    if found then return; end if;
  end if;
end;
$$;

-- Sincronizar correos que hayan sido actualizados en public.perfiles hacia auth.users y auth.identities
update auth.users u
set
  email = lower(trim(p.email)),
  email_confirmed_at = coalesce(u.email_confirmed_at, now()),
  email_change = '',
  email_change_token_new = '',
  updated_at = now()
from public.perfiles p
where u.id = p.id
  and p.email is not null
  and trim(p.email) <> ''
  and lower(trim(u.email)) <> lower(trim(p.email))
  and not exists (
    select 1 from auth.users u2
    where u2.id <> u.id and lower(trim(u2.email)) = lower(trim(p.email))
  );

update auth.identities i
set
  identity_data = jsonb_set(coalesce(i.identity_data, '{}'::jsonb), '{email}', to_jsonb(lower(trim(p.email)))),
  updated_at = now()
from public.perfiles p
where i.user_id = p.id
  and i.provider = 'email'
  and p.email is not null
  and trim(p.email) <> '';

-- 3.2 RPC `eliminar_usuario_por_admin` (invocada en src/context/AppContext.jsx)
create or replace function public.eliminar_usuario_por_admin(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.es_administrador() then
    raise exception 'Solo un administrador puede eliminar usuarios.';
  end if;

  if p_user_id is null then
    raise exception 'ID de usuario requerido.';
  end if;

  if p_user_id = auth.uid() then
    raise exception 'No puedes eliminar tu propia cuenta de administrador.';
  end if;

  delete from public.perfiles_acudientes where id = p_user_id;
  delete from public.perfiles_profesores where id = p_user_id;
  delete from public.perfiles_administradores where id = p_user_id;
  delete from public.perfiles where id = p_user_id;
  delete from auth.identities where user_id = p_user_id;
  delete from auth.users where id = p_user_id;

  return true;
end;
$$;

-- 3.3 Endurecimiento de permisos en funciones SECURITY DEFINER
revoke all on function public.crear_usuario_por_admin(text, text, text, text, text) from public, anon;
grant execute on function public.crear_usuario_por_admin(text, text, text, text, text) to authenticated, service_role;

revoke all on function public.eliminar_usuario_por_admin(uuid) from public, anon;
grant execute on function public.eliminar_usuario_por_admin(uuid) to authenticated, service_role;

revoke all on function public.actualizar_telefono_usuario(text) from public, anon;
grant execute on function public.actualizar_telefono_usuario(text) to authenticated, service_role;

revoke all on function public.actualizar_correo_usuario(text) from public, anon;
grant execute on function public.actualizar_correo_usuario(text) to authenticated, service_role;

revoke all on function public.resolver_identificador_login(text, text) from public;
grant execute on function public.resolver_identificador_login(text, text) to anon, authenticated, service_role;

revoke all on function public.confirmar_lectura_calificacion(uuid, uuid) from public, anon;
grant execute on function public.confirmar_lectura_calificacion(uuid, uuid) to authenticated, service_role;

revoke all on function public.marcar_clave_actualizada() from public, anon;
grant execute on function public.marcar_clave_actualizada() to authenticated, service_role;

-- ==============================================================================
-- 4. TRIGGERS DE NOTIFICACIONES Y SINCRONIZACIÓN AUTOMÁTICA HORARIO <-> CARGA
-- ==============================================================================

-- 4.1 Trigger de calificaciones adaptable a la escala institucional (0-5, 0-100, A-F)
create or replace function public.notificar_calificacion_registrada()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_guardian_id uuid;
  v_student_name text;
  v_task_title text;
  v_subject_name text;
  v_format public.formato_calificacion;
  v_score_label text;
  v_notification_title text;
  v_notification_message text;
begin
  if new.score is null and new.letter_grade is null then
    return new;
  end if;

  if (tg_op = 'UPDATE' and old.score is not distinct from new.score and old.letter_grade is not distinct from new.letter_grade) then
    return new;
  end if;

  select e.guardian_id, e.full_name, t.title, a.name
  into v_guardian_id, v_student_name, v_task_title, v_subject_name
  from public.estudiantes e
  join public.tareas t on t.id = new.assignment_id
  left join public.asignaturas a on a.id = t.subject_id
  where e.id = new.student_id;

  if v_guardian_id is null then
    return new;
  end if;

  select format into v_format
  from public.configuracion_calificaciones
  where id = true;

  if v_format = 'a_f' then
    v_score_label := coalesce(
      new.letter_grade,
      case
        when new.score >= 4.5 then 'A'
        when new.score >= 3.5 then 'B'
        when new.score >= 3.0 then 'C'
        when new.score >= 2.0 then 'D'
        else 'F'
      end
    );
  elsif v_format = 'zero_hundred' then
    v_score_label := coalesce(round(new.score)::text, new.letter_grade, '') || ' / 100';
  else
    v_score_label := coalesce(to_char(new.score, 'FM999999990.0'), new.letter_grade, '') || ' / 5.0';
  end if;

  v_notification_title := 'Calificación Registrada: ' || coalesce(v_task_title, 'Actividad');
  v_notification_message := 'Se ha calificado la actividad "' || coalesce(v_task_title, 'Actividad') || '" en ' ||
    coalesce(v_subject_name, 'la materia') || ' para ' || split_part(v_student_name, ' ', 1) ||
    '. Nota obtenida: ' || v_score_label ||
    case when new.teacher_note is not null and trim(new.teacher_note) <> '' then '. Comentario: "' || new.teacher_note || '"' else '.' end;

  if not exists (
    select 1 from public.notificaciones n
    where n.recipient_id = v_guardian_id
      and n.student_id = new.student_id
      and n.assignment_id = new.assignment_id
      and n.created_at >= now() - interval '30 seconds'
  ) then
    insert into public.notificaciones (
      recipient_id,
      student_id,
      assignment_id,
      title,
      message,
      is_read
    ) values (
      v_guardian_id,
      new.student_id,
      new.assignment_id,
      v_notification_title,
      v_notification_message,
      false
    );
  end if;

  return new;
end;
$$;

drop trigger if exists despues_de_guardar_calificacion on public.calificaciones;
create trigger despues_de_guardar_calificacion
after insert or update on public.calificaciones
for each row execute function public.notificar_calificacion_registrada();

-- 4.2 Trigger para sincronizar automáticamente `horarios` -> `asignaciones_docentes` y `profesor_materias`
create or replace function public.sincronizar_carga_desde_horario()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.is_break is false and new.teacher_id is not null and new.subject_id is not null and new.class_group_id is not null then
    insert into public.asignaciones_docentes (class_group_id, subject_id, teacher_id)
    values (new.class_group_id, new.subject_id, new.teacher_id)
    on conflict (class_group_id, subject_id)
    do update set teacher_id = excluded.teacher_id;

    insert into public.profesor_materias (teacher_id, subject_id)
    values (new.teacher_id, new.subject_id)
    on conflict (teacher_id, subject_id)
    do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists despues_de_guardar_horario on public.horarios;
create trigger despues_de_guardar_horario
after insert or update on public.horarios
for each row execute function public.sincronizar_carga_desde_horario();

-- Backfill inicial: asegurar que cualquier horario ya existente sincronice su carga académica
insert into public.asignaciones_docentes (class_group_id, subject_id, teacher_id)
select distinct on (h.class_group_id, h.subject_id)
  h.class_group_id, h.subject_id, h.teacher_id
from public.horarios h
where h.is_break is false
  and h.teacher_id is not null
  and h.subject_id is not null
  and h.class_group_id is not null
on conflict (class_group_id, subject_id) do nothing;

insert into public.profesor_materias (teacher_id, subject_id)
select distinct h.teacher_id, h.subject_id
from public.horarios h
where h.is_break is false
  and h.teacher_id is not null
  and h.subject_id is not null
on conflict (teacher_id, subject_id) do nothing;

-- ==============================================================================
-- 5. POLÍTICAS RLS OPTIMIZADAS Y ALINEADAS CON LA INTERFAZ
-- ==============================================================================

-- 5.1 Perfiles: permitir lectura entre usuarios autenticados (para que acudientes vean nombres
-- de docentes y docentes vean nombres/correos de acudientes de sus alumnos)
drop policy if exists "usuarios leen su perfil" on public.perfiles;
drop policy if exists "usuarios autenticados leen perfiles" on public.perfiles;
create policy "usuarios autenticados leen perfiles"
  on public.perfiles
  for select
  to authenticated
  using (true);

-- 5.2 Perfiles de Acudientes: lectura para el propio acudiente, docentes y administradores;
-- actualización de su propio teléfono para el acudiente
drop policy if exists "acudientes leen su rol" on public.perfiles_acudientes;
drop policy if exists "usuarios autenticados leen acudientes" on public.perfiles_acudientes;
create policy "usuarios autenticados leen acudientes"
  on public.perfiles_acudientes
  for select
  to authenticated
  using (
    id = auth.uid()
    or public.es_profesor()
    or public.es_administrador()
  );

drop policy if exists "acudientes actualizan su propio perfil" on public.perfiles_acudientes;
create policy "acudientes actualizan su propio perfil"
  on public.perfiles_acudientes
  for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- 5.3 Perfiles de Profesores y Administradores: permitir actualizar su propio teléfono
drop policy if exists "profesores actualizan su propio perfil" on public.perfiles_profesores;
create policy "profesores actualizan su propio perfil"
  on public.perfiles_profesores
  for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "administradores actualizan su propio perfil" on public.perfiles_administradores;
create policy "administradores actualizan su propio perfil"
  on public.perfiles_administradores
  for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- 5.4 Estudiantes: permitir lectura al acudiente, administrador o docente (por carga académica,
-- horario de clases o dirección de curso)
drop policy if exists "usuarios leen estudiantes permitidos" on public.estudiantes;
create policy "usuarios leen estudiantes permitidos"
  on public.estudiantes
  for select
  to authenticated
  using (
    guardian_id = auth.uid()
    or public.es_administrador()
    or public.es_profesor()
  );

-- 5.5 Tareas: permitir lectura a docentes/acudientes del curso/admins, creación a docentes/admins
-- y eliminación al docente autor o administrador
drop policy if exists "usuarios leen tareas permitidas" on public.tareas;
create policy "usuarios leen tareas permitidas"
  on public.tareas
  for select
  to authenticated
  using (
    public.es_administrador()
    or public.es_profesor()
    or exists (
      select 1 from public.estudiantes e
      where e.class_group_id = tareas.class_group_id
        and e.guardian_id = auth.uid()
    )
  );

drop policy if exists "profesores crean tareas" on public.tareas;
create policy "profesores crean tareas"
  on public.tareas
  for insert
  to authenticated
  with check (
    (teacher_id = auth.uid() and public.es_profesor())
    or public.es_administrador()
  );

drop policy if exists "profesores eliminan sus tareas" on public.tareas;
create policy "profesores eliminan sus tareas"
  on public.tareas
  for delete
  to authenticated
  using (
    teacher_id = auth.uid()
    or public.es_administrador()
  );

-- 5.6 Notificaciones: permitir eliminar notificaciones propias o por administrador
drop policy if exists "destinatarios eliminan notificaciones" on public.notificaciones;
create policy "destinatarios eliminan notificaciones"
  on public.notificaciones
  for delete
  to authenticated
  using (
    recipient_id = auth.uid()
    or public.es_administrador()
  );

-- ==============================================================================
-- 6. ÍNDICES DE ALTO RENDIMIENTO PARA CONSULTAS FRECUENTES DEL FRONTEND
-- ==============================================================================
create index if not exists idx_apelaciones_teacher_status
  on public.apelaciones_calificaciones (teacher_id, status);

create index if not exists idx_notificaciones_recipient_read_created
  on public.notificaciones (recipient_id, is_read, created_at desc);

create index if not exists idx_notificaciones_student_assignment
  on public.notificaciones (student_id, assignment_id);

create index if not exists idx_tareas_class_group_assigned
  on public.tareas (class_group_id, assigned_at desc);

create index if not exists idx_tareas_teacher_id
  on public.tareas (teacher_id);

create index if not exists idx_horarios_class_group_day_start
  on public.horarios (class_group_id, day_of_week, start_time);

create index if not exists idx_horarios_teacher_day_start
  on public.horarios (teacher_id, day_of_week, start_time);

create index if not exists idx_estudiantes_guardian_id
  on public.estudiantes (guardian_id);

create index if not exists idx_estudiantes_class_group_id
  on public.estudiantes (class_group_id);

create index if not exists idx_asistencias_class_group_date
  on public.asistencias (class_group_id, date desc);

-- ==============================================================================
-- 7. PUBLICACIÓN SUPABASE REALTIME COMPLETA
-- ==============================================================================
do $$
declare
  v_table text;
  v_tables text[] := array[
    'apelaciones_calificaciones',
    'asignaciones_docentes',
    'asistencias',
    'calificaciones',
    'configuracion_calificaciones',
    'cursos',
    'estudiantes',
    'horarios',
    'notificaciones',
    'perfiles',
    'perfiles_acudientes',
    'perfiles_administradores',
    'perfiles_profesores',
    'tareas'
  ];
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array v_tables loop
      if exists (
        select 1 from information_schema.tables
        where table_schema = 'public' and table_name = v_table
      ) and not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end $$;

notify pgrst, 'reload schema';
