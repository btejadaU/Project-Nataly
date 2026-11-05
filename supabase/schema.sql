-- Project Nataly: perfiles separados por rol.
-- Ejecutar despues de clear_existing_data.sql.

create extension if not exists pgcrypto;
create type public.formato_calificacion as enum ('a_f', 'one_five', 'zero_hundred');

create table public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  avatar_url text,
  must_change_password boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.perfiles_administradores (
  id uuid primary key references public.perfiles(id) on delete cascade,
  document_number text unique,
  phone text,
  created_at timestamptz not null default now()
);

create table public.perfiles_profesores (
  id uuid primary key references public.perfiles(id) on delete cascade,
  document_number text unique,
  phone text,
  created_at timestamptz not null default now()
);

create table public.perfiles_acudientes (
  id uuid primary key references public.perfiles(id) on delete cascade,
  document_number text unique,
  phone text,
  created_at timestamptz not null default now()
);

create table public.salones (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  building text,
  created_at timestamptz not null default now()
);

create table public.grados (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  numeric_level smallint not null unique check (numeric_level between 1 and 12),
  created_at timestamptz not null default now()
);

create table public.cursos (
  id uuid primary key default gen_random_uuid(),
  grado_id uuid not null references public.grados(id) on delete restrict,
  section text not null check (length(section) between 1 and 3),
  salon_id uuid not null references public.salones(id) on delete restrict,
  director_id uuid references public.perfiles_profesores(id) on delete set null,
  schedule_config jsonb not null default '{"startHour":"07:00","totalSlots":6,"breaks":[]}'::jsonb,
  created_at timestamptz not null default now(),
  unique (grado_id, section)
);

create table public.asignaturas (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  icon text,
  color text,
  created_at timestamptz not null default now()
);

create table public.estudiantes (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  document_number text unique,
  student_code text not null unique,
  class_group_id uuid not null references public.cursos(id) on delete restrict,
  guardian_id uuid not null references public.perfiles_acudientes(id) on delete restrict,
  avatar_url text,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now()
);

create table public.asignaciones_docentes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.perfiles_profesores(id) on delete cascade,
  subject_id uuid not null references public.asignaturas(id) on delete cascade,
  class_group_id uuid not null references public.cursos(id) on delete cascade,
  academic_year integer not null default extract(year from current_date)::integer,
  unique (class_group_id, subject_id),
  unique (teacher_id, subject_id, class_group_id, academic_year)
);

create table public.horarios (
  id uuid primary key default gen_random_uuid(),
  class_group_id uuid not null references public.cursos(id) on delete cascade,
  subject_id uuid references public.asignaturas(id) on delete set null,
  teacher_id uuid references public.perfiles_profesores(id) on delete set null,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  start_time time not null,
  end_time time not null,
  topic text,
  is_break boolean not null default false,
  label text
);

-- Relación muchos-a-muchos entre profesores y las materias que dictan
create table if not exists public.profesor_materias (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.perfiles_profesores(id) on delete cascade,
  subject_id uuid not null references public.asignaturas(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (teacher_id, subject_id)
);

create table if not exists public.configuracion (
  id integer primary key default 1,
  version_minima text not null default '0.1.13',
  url_actualizacion text,
  created_at timestamptz not null default now()
);
insert into public.configuracion (id, version_minima) values (1, '0.1.13') on conflict (id) do nothing;

create table public.configuracion_calificaciones (
  id boolean primary key default true check (id),
  format public.formato_calificacion not null default 'one_five',
  passing_value numeric not null default 3.0,
  updated_by uuid references public.perfiles_administradores(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.configuracion_calificaciones (id) values (true) on conflict (id) do nothing;

create table public.tareas (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  subject_id uuid not null references public.asignaturas(id) on delete restrict,
  class_group_id uuid not null references public.cursos(id) on delete restrict,
  teacher_id uuid not null references public.perfiles_profesores(id) on delete restrict,
  assigned_at timestamptz not null default now(),
  due_date date,
  status text not null default 'pending' check (status in ('pending', 'graded', 'notified'))
);

create table public.calificaciones (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.tareas(id) on delete cascade,
  student_id uuid not null references public.estudiantes(id) on delete cascade,
  score numeric,
  letter_grade text,
  teacher_note text,
  is_notified boolean not null default false,
  notified_at timestamptz,
  is_read boolean not null default false,
  read_at timestamptz,
  unique (assignment_id, student_id),
  check (score is null or score >= 0),
  check (letter_grade is null or letter_grade in ('A', 'B', 'C', 'D', 'F'))
);

create table public.notificaciones (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.perfiles(id) on delete cascade,
  student_id uuid references public.estudiantes(id) on delete cascade,
  assignment_id uuid references public.tareas(id) on delete cascade,
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.apelaciones_calificaciones (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.tareas(id) on delete cascade,
  student_id uuid not null references public.estudiantes(id) on delete cascade,
  guardian_id uuid references public.perfiles_acudientes(id) on delete set null,
  teacher_id uuid references public.perfiles_profesores(id) on delete set null,
  subject_id uuid references public.asignaturas(id) on delete set null,
  class_group_id uuid references public.cursos(id) on delete set null,
  reason text not null,
  status text not null default 'EN_REVISION' check (status in ('CALIFICADA', 'EN_REVISION', 'REVISION_ACEPTADA', 'REVISION_RECHAZADA')),
  teacher_response text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assignment_id, student_id)
);

create type public.estado_asistencia as enum ('presente', 'ausente', 'tardanza', 'justificada');

create table public.asistencias (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.estudiantes(id) on delete cascade,
  class_group_id uuid not null references public.cursos(id) on delete cascade,
  subject_id uuid references public.asignaturas(id) on delete set null,
  teacher_id uuid references public.perfiles_profesores(id) on delete set null,
  date date not null default current_date,
  status public.estado_asistencia not null default 'presente',
  note text,
  created_at timestamptz not null default now(),
  unique (student_id, class_group_id, subject_id, date)
);

create or replace function public.notificar_asistencia_completa()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_guardian_id uuid;
  v_student_name text;
  v_subject_name text;
  v_title text;
  v_message text;
begin
  select guardian_id, full_name into v_guardian_id, v_student_name
  from public.estudiantes
  where id = new.student_id;

  if v_guardian_id is null then
    return new;
  end if;

  if new.subject_id is not null then
    select name into v_subject_name from public.asignaturas where id = new.subject_id;
  else
    v_subject_name := 'la jornada escolar';
  end if;

  if new.status = 'presente' then
    v_title := 'Asistencia Registrada';
    v_message := 'El estudiante ' || v_student_name || ' asistió puntualmente a ' || coalesce(v_subject_name, 'la clase') || ' el día ' || to_char(new.date, 'DD/MM/YYYY') || '.';
  elsif new.status = 'ausente' then
    v_title := 'Alerta de Inasistencia';
    v_message := 'Se registró una inasistencia para ' || v_student_name || ' en la clase de ' || coalesce(v_subject_name, 'la materia') || ' el día ' || to_char(new.date, 'DD/MM/YYYY') || '.' ||
                 case when new.note is not null and btrim(new.note) <> '' then ' Observación: ' || new.note else '' end;
  elsif new.status = 'tardanza' then
    v_title := 'Reporte de Llegada Tarde';
    v_message := 'Se registró una llegada tarde de ' || v_student_name || ' en la clase de ' || coalesce(v_subject_name, 'la materia') || ' el día ' || to_char(new.date, 'DD/MM/YYYY') || '.' ||
                 case when new.note is not null and btrim(new.note) <> '' then ' Observación: ' || new.note else '' end;
  elsif new.status = 'justificada' then
    v_title := 'Asistencia Justificada';
    v_message := 'Se registró excusa/inasistencia justificada para ' || v_student_name || ' en ' || coalesce(v_subject_name, 'la materia') || ' el día ' || to_char(new.date, 'DD/MM/YYYY') || '.';
  else
    return new;
  end if;

  insert into public.notificaciones (
    recipient_id,
    student_id,
    title,
    message,
    is_read
  ) values (
    v_guardian_id,
    new.student_id,
    v_title,
    v_message,
    false
  );

  return new;
end;
$$;

create trigger despues_de_guardar_asistencia
after insert or update of status, note on public.asistencias
for each row execute procedure public.notificar_asistencia_completa();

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
begin
  if new.score is null and new.letter_grade is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and old.score is not distinct from new.score and old.letter_grade is not distinct from new.letter_grade and old.teacher_note is not distinct from new.teacher_note then
    return new;
  end if;

  select guardian_id, full_name into v_guardian_id, v_student_name
  from public.estudiantes
  where id = new.student_id;

  if v_guardian_id is null then
    return new;
  end if;

  select t.title, a.name into v_task_title, v_subject_name
  from public.tareas t
  left join public.asignaturas a on a.id = t.subject_id
  where t.id = new.assignment_id;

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
    v_score_label := coalesce(round(new.score::numeric, 1)::text, new.letter_grade, '') || ' / 5.0';
  end if;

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
    'Nueva Calificación: ' || coalesce(v_subject_name, 'Actividad Evaluada'),
    'El docente ha calificado la actividad "' || coalesce(v_task_title, 'Tarea') || '" de ' || split_part(v_student_name, ' ', 1) ||
    '. Nota obtenida: ' || v_score_label || '.' ||
    case when new.teacher_note is not null and btrim(new.teacher_note) <> '' then ' Observación: "' || new.teacher_note || '"' else '' end,
    false
  );

  return new;
end;
$$;

create trigger despues_de_guardar_calificacion
after insert or update of score, letter_grade, teacher_note on public.calificaciones
for each row execute procedure public.notificar_calificacion_registrada();

create or replace function public.notificar_nueva_tarea()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  v_subject_name text;
  v_student record;
begin
  select name into v_subject_name from public.asignaturas where id = new.subject_id;

  for v_student in
    select id, guardian_id, full_name
    from public.estudiantes
    where class_group_id = new.class_group_id and guardian_id is not null
  loop
    insert into public.notificaciones (
      recipient_id,
      student_id,
      assignment_id,
      title,
      message,
      is_read
    ) values (
      v_student.guardian_id,
      v_student.id,
      new.id,
      'Nueva Tarea: ' || new.title,
      'Se ha asignado una nueva tarea en ' || coalesce(v_subject_name, 'la materia') || ': "' || new.title || '"' ||
      case when new.due_date is not null then '. Fecha de entrega: ' || to_char(new.due_date, 'DD/MM/YYYY') else '.' end,
      false
    );
  end loop;

  return new;
end;
$$;

create trigger despues_de_crear_tarea
after insert on public.tareas
for each row execute procedure public.notificar_nueva_tarea();

create or replace function public.al_crear_usuario()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.perfiles (id, full_name, email, avatar_url)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)), new.email, new.raw_user_meta_data ->> 'avatar_url');
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.al_crear_usuario();

create or replace function public.resolver_inicio_acudiente(login_identifier text)
returns table (email text)
language sql security definer set search_path = public
as $$
  select p.email
  from public.perfiles p
  join public.perfiles_acudientes a on a.id = p.id
  where lower(p.email) = lower(trim(login_identifier))
     or a.document_number = trim(login_identifier)
     or exists (select 1 from public.estudiantes e where e.guardian_id = a.id and (e.student_code = trim(login_identifier) or e.document_number = trim(login_identifier)))
  limit 1;
$$;
create or replace function public.resolver_identificador_login(login_identifier text, login_role text default null)
returns table (email text)
language plpgsql security definer set search_path = public
as $$
declare
  v_clean text := trim(login_identifier);
begin
  if v_clean = '' then
    return;
  end if;

  if v_clean like '%@%' then
    return query
    select p.email
    from public.perfiles p
    where lower(p.email) = lower(v_clean)
    limit 1;
    return;
  end if;

  if login_role = 'teacher' or login_role is null then
    return query
    select p.email
    from public.perfiles p
    join public.perfiles_profesores prof on prof.id = p.id
    where prof.document_number = v_clean
    limit 1;
    if found then return; end if;
  end if;

  if login_role = 'guardian' or login_role is null then
    return query
    select p.email
    from public.perfiles p
    join public.perfiles_acudientes a on a.id = p.id
    where a.document_number = v_clean
       or exists (
         select 1 from public.estudiantes e
         where e.guardian_id = a.id
           and (e.student_code = v_clean or e.document_number = v_clean)
       )
    limit 1;
    if found then return; end if;
  end if;

  if login_role = 'admin' or login_role is null then
    return query
    select p.email
    from public.perfiles p
    join public.perfiles_administradores adm on adm.id = p.id
    where adm.document_number = v_clean
    limit 1;
    if found then return; end if;
  end if;
end;
$$;
revoke all on function public.resolver_identificador_login(text, text) from public;
grant execute on function public.resolver_identificador_login(text, text) to anon, authenticated;

create or replace function public.marcar_clave_actualizada()
returns boolean
language plpgsql security definer set search_path = public
as $$
begin
  update public.perfiles
  set must_change_password = false
  where id = auth.uid();
  return true;
end;
$$;
revoke all on function public.marcar_clave_actualizada() from public;
grant execute on function public.marcar_clave_actualizada() to authenticated;

create or replace function public.es_administrador()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (select 1 from public.perfiles_administradores where id = auth.uid());
$$;

create or replace function public.es_profesor()
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (select 1 from public.perfiles_profesores where id = auth.uid());
$$;

alter table public.perfiles enable row level security;
alter table public.perfiles_administradores enable row level security;
alter table public.perfiles_profesores enable row level security;
alter table public.perfiles_acudientes enable row level security;
alter table public.salones enable row level security;
alter table public.grados enable row level security;
alter table public.cursos enable row level security;
alter table public.asignaturas enable row level security;
alter table public.estudiantes enable row level security;
alter table public.asignaciones_docentes enable row level security;
alter table public.profesor_materias enable row level security;
alter table public.horarios enable row level security;
alter table public.configuracion_calificaciones enable row level security;
alter table public.tareas enable row level security;
alter table public.calificaciones enable row level security;
alter table public.notificaciones enable row level security;
alter table public.asistencias enable row level security;
alter table public.apelaciones_calificaciones enable row level security;

create policy "usuarios leen su perfil" on public.perfiles for select to authenticated using (id = auth.uid() or public.es_administrador());
create policy "usuarios actualizan su propio perfil" on public.perfiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "administradores gestionan perfiles" on public.perfiles for all to authenticated using (public.es_administrador()) with check (public.es_administrador());
create policy "usuarios leen su rol" on public.perfiles_administradores for select to authenticated using (id = auth.uid() or public.es_administrador());
create policy "administradores gestionan administradores" on public.perfiles_administradores for all to authenticated using (public.es_administrador()) with check (public.es_administrador());
create policy "usuarios leen profesores" on public.perfiles_profesores for select to authenticated using (true);
create policy "administradores gestionan profesores" on public.perfiles_profesores for all to authenticated using (public.es_administrador()) with check (public.es_administrador());
create policy "acudientes leen su rol" on public.perfiles_acudientes for select to authenticated using (id = auth.uid() or public.es_administrador());
create policy "administradores gestionan acudientes" on public.perfiles_acudientes for all to authenticated using (public.es_administrador()) with check (public.es_administrador());
create policy "usuarios leen salones" on public.salones for select to authenticated using (true);
create policy "administradores gestionan salones" on public.salones for all to authenticated using (public.es_administrador()) with check (public.es_administrador());
create policy "usuarios leen grados" on public.grados for select to authenticated using (true);
create policy "administradores gestionan grados" on public.grados for all to authenticated using (public.es_administrador()) with check (public.es_administrador());

create policy "usuarios leen cursos" on public.cursos for select to authenticated using (true);
create policy "administradores gestionan cursos" on public.cursos for all to authenticated using (public.es_administrador()) with check (public.es_administrador());
create policy "usuarios leen asignaturas" on public.asignaturas for select to authenticated using (true);
create policy "administradores gestionan asignaturas" on public.asignaturas for all to authenticated using (public.es_administrador()) with check (public.es_administrador());
create policy "usuarios leen estudiantes permitidos" on public.estudiantes for select to authenticated using (guardian_id = auth.uid() or public.es_administrador() or exists (select 1 from public.asignaciones_docentes a where a.teacher_id = auth.uid() and a.class_group_id = estudiantes.class_group_id));
create policy "administradores gestionan estudiantes" on public.estudiantes for all to authenticated using (public.es_administrador()) with check (public.es_administrador());
create policy "usuarios leen asignaciones docentes" on public.asignaciones_docentes for select to authenticated using (true);
create policy "administradores gestionan asignaciones docentes" on public.asignaciones_docentes for all to authenticated using (public.es_administrador()) with check (public.es_administrador());
create policy "usuarios leen horarios" on public.horarios for select to authenticated using (true);
create policy "administradores gestionan horarios" on public.horarios for all to authenticated using (public.es_administrador()) with check (public.es_administrador());
create policy "usuarios leen tareas permitidas" on public.tareas for select to authenticated using (public.es_administrador() or teacher_id = auth.uid() or exists (select 1 from public.estudiantes e where e.class_group_id = tareas.class_group_id and e.guardian_id = auth.uid()));
create policy "profesores crean tareas" on public.tareas for insert to authenticated with check (teacher_id = auth.uid() and public.es_profesor());
create policy "profesores actualizan tareas" on public.tareas for update to authenticated using (teacher_id = auth.uid() or public.es_administrador()) with check (teacher_id = auth.uid() or public.es_administrador());
create policy "usuarios leen calificaciones permitidas" on public.calificaciones for select to authenticated using (public.es_administrador() or exists (select 1 from public.tareas t where t.id = assignment_id and t.teacher_id = auth.uid()) or exists (select 1 from public.estudiantes e where e.id = student_id and e.guardian_id = auth.uid()));
create policy "profesores gestionan calificaciones" on public.calificaciones for all to authenticated using (public.es_administrador() or exists (select 1 from public.tareas t where t.id = assignment_id and t.teacher_id = auth.uid())) with check (public.es_administrador() or exists (select 1 from public.tareas t where t.id = assignment_id and t.teacher_id = auth.uid()));
create policy "acudientes leen notificaciones" on public.notificaciones for select to authenticated using (recipient_id = auth.uid());
create policy "acudientes actualizan notificaciones" on public.notificaciones for update to authenticated using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
create policy "usuarios leen configuracion" on public.configuracion_calificaciones for select to authenticated using (true);
create policy "administradores gestionan configuracion" on public.configuracion_calificaciones for all to authenticated using (public.es_administrador()) with check (public.es_administrador());

create policy "usuarios leen asistencias permitidas" on public.asistencias for select to authenticated using (
  public.es_administrador()
  or teacher_id = auth.uid()
  or exists (select 1 from public.estudiantes e where e.id = asistencias.student_id and e.guardian_id = auth.uid())
);
create policy "profesores gestionan asistencias" on public.asistencias for all to authenticated using (
  public.es_administrador() or teacher_id = auth.uid() or public.es_profesor()
) with check (
  public.es_administrador() or teacher_id = auth.uid() or public.es_profesor()
);

-- Despues de crear el primer usuario en Authentication:
-- insert into public.perfiles_administradores (id) select id from public.perfiles where email = 'admin@tu-colegio.edu.co';

-- Permite al acudiente confirmar la lectura (firma) de una calificación de su estudiante
-- sin concederle permisos de escritura sobre otras columnas de calificaciones.
create or replace function public.confirmar_lectura_calificacion(p_assignment_id uuid, p_student_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.estudiantes e where e.id = p_student_id and e.guardian_id = auth.uid()) then
    raise exception 'No autorizado';
  end if;
  update public.calificaciones set is_read = true, read_at = now()
   where assignment_id = p_assignment_id and student_id = p_student_id;
  update public.notificaciones set is_read = true
   where assignment_id = p_assignment_id and student_id = p_student_id and recipient_id = auth.uid();
end;
$$;
revoke all on function public.confirmar_lectura_calificacion(uuid, uuid) from public;
grant execute on function public.confirmar_lectura_calificacion(uuid, uuid) to authenticated;

-- Tabla de configuración institucional y actualización de versión (APK)
create table if not exists public.configuracion (
  id int4 primary key default 1,
  version_minima text not null default '0.0.1',
  url_actualizacion text,
  created_at timestamptz not null default now()
);

insert into public.configuracion (id, version_minima, url_actualizacion)
values (1, '0.0.1', null)
on conflict (id) do nothing;

alter table public.configuracion enable row level security;

-- Permitir lectura a cualquier cliente (incluso antes de autenticarse) para verificación de versión
create policy "lectura publica de configuracion" on public.configuracion
  for select to public
  using (true);

-- Solo administradores pueden modificar versión mínima o URL de descarga
create policy "administradores gestionan configuracion general" on public.configuracion
  for all to authenticated
  using (public.es_administrador())
  with check (public.es_administrador());

-- Permite a un administrador registrar acudientes o profesores directamente sin requerir Edge Functions
create or replace function public.crear_usuario_por_admin(
  p_full_name text,
  p_email text,
  p_document_number text default null,
  p_phone text default null,
  p_role text default 'guardian'
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_user_id uuid;
  v_clean_email text;
  v_clean_doc text;
  v_clean_phone text;
begin
  if not public.es_administrador() then
    raise exception 'Solo un administrador puede crear usuarios.';
  end if;

  if p_role not in ('guardian', 'teacher') then
    raise exception 'Rol no válido. Debe ser guardian o teacher.';
  end if;

  v_clean_email := lower(trim(p_email));
  v_clean_doc := nullif(trim(p_document_number), '');
  v_clean_phone := nullif(trim(p_phone), '');

  -- Validar si el correo ya existe
  if exists (select 1 from auth.users where lower(email) = v_clean_email) then
    raise exception 'duplicate key value violates unique constraint "users_email_key"';
  end if;

  -- Validar documento único según el rol
  if v_clean_doc is null then
    raise exception 'El número de documento (cédula) es obligatorio para crear el usuario.';
  end if;

  if p_role = 'guardian' and exists (select 1 from public.perfiles_acudientes where document_number = v_clean_doc) then
    raise exception 'duplicate key value violates unique constraint "perfiles_acudientes_document_number_key"';
  elsif p_role = 'teacher' and exists (select 1 from public.perfiles_profesores where document_number = v_clean_doc) then
    raise exception 'duplicate key value violates unique constraint "perfiles_profesores_document_number_key"';
  end if;

  v_user_id := gen_random_uuid();

  -- Insertar en auth.users con contraseña igual al documento (cifrada con crypt y salt blowfish)
  -- Nota: GoTrue (Supabase Auth) requiere campos de token no-nulos ('') para evitar error 500 en el login
  insert into auth.users (
    id,
    instance_id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change,
    raw_app_meta_data,
    raw_user_meta_data,
    is_super_admin,
    created_at,
    updated_at
  )
  values (
    v_user_id,
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    v_clean_email,
    crypt(v_clean_doc, gen_salt('bf')),
    now(),
    '',
    '',
    '',
    '',
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', trim(p_full_name)),
    false,
    now(),
    now()
  );

  -- Insertar en auth.identities (provider_id debe ser el user_id para email auth)
  insert into auth.identities (
    id,
    user_id,
    provider_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  )
  values (
    v_user_id,
    v_user_id,
    v_user_id::text,
    jsonb_build_object('sub', v_user_id::text, 'email', v_clean_email),
    'email',
    now(),
    now(),
    now()
  );

  -- Marcar que debe cambiar la contraseña en su primer inicio
  update public.perfiles
  set must_change_password = true
  where id = v_user_id;

  -- Insertar en la tabla de rol correspondiente
  if p_role = 'guardian' then
    insert into public.perfiles_acudientes (id, document_number, phone)
    values (v_user_id, v_clean_doc, v_clean_phone)
    on conflict (id) do update set document_number = excluded.document_number, phone = excluded.phone;
  else
    insert into public.perfiles_profesores (id, document_number, phone)
    values (v_user_id, v_clean_doc, v_clean_phone)
    on conflict (id) do update set document_number = excluded.document_number, phone = excluded.phone;
  end if;

  return v_user_id;
end;
$$;

revoke all on function public.crear_usuario_por_admin(text, text, text, text, text) from public, anon;
grant execute on function public.crear_usuario_por_admin(text, text, text, text, text) to authenticated, service_role;

-- Permite a un administrador eliminar un usuario por completo
create or replace function public.eliminar_usuario_por_admin(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.es_administrador() then
    raise exception 'Solo un administrador puede eliminar usuarios.';
  end if;

  -- Borra de auth.users, lo que por cascada borra perfiles, perfiles_acudientes o perfiles_profesores
  delete from auth.users where id = p_user_id;
end;
$$;

revoke all on function public.eliminar_usuario_por_admin(uuid) from public, anon;
grant execute on function public.eliminar_usuario_por_admin(uuid) to authenticated, service_role;

-- Permite a cualquier usuario actualizar su número de teléfono
create or replace function public.actualizar_telefono_usuario(p_phone text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := nullif(trim(p_phone), '');
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  update public.perfiles_acudientes set phone = v_clean where id = auth.uid();
  update public.perfiles_profesores set phone = v_clean where id = auth.uid();
  update public.perfiles_administradores set phone = v_clean where id = auth.uid();
  return true;
end;
$$;

revoke all on function public.actualizar_telefono_usuario(text) from public;
grant execute on function public.actualizar_telefono_usuario(text) to authenticated;

-- Permite a cualquier usuario actualizar su correo electrónico con límite de 2 cambios por hora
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

revoke all on function public.actualizar_correo_usuario(text) from public, anon;
grant execute on function public.actualizar_correo_usuario(text) to authenticated, service_role;

notify pgrst, 'reload schema';


