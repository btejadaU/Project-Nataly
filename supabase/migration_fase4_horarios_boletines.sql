-- Project Nataly - Fase 4: Migración de Horarios Automáticos, Períodos Académicos,
-- Ranking Privado por Salón y Configuración/Diseño de Boletines.
-- Script idempotente: puede ejecutarse de forma segura sobre una base existente.

-- 1. Intensidad horaria semanal por asignatura y curso
alter table public.asignaciones_docentes
  add column if not exists weekly_hours smallint not null default 2;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'asignaciones_docentes_weekly_hours_check'
      and conrelid = 'public.asignaciones_docentes'::regclass
  ) then
    alter table public.asignaciones_docentes
      add constraint asignaciones_docentes_weekly_hours_check
      check (weekly_hours between 1 and 20);
  end if;
end
$$;

-- 2. Períodos académicos configurables por el administrador (Opción A: P1 - P4)
create table if not exists public.periodos_academicos (
  id uuid primary key default gen_random_uuid(),
  academic_year integer not null default extract(year from current_date)::integer,
  period_number smallint not null check (period_number between 1 and 4),
  name text not null,
  start_date date not null,
  end_date date not null,
  updated_at timestamptz not null default now(),
  check (start_date <= end_date),
  unique (academic_year, period_number)
);

alter table public.periodos_academicos enable row level security;

drop policy if exists "usuarios leen periodos academicos" on public.periodos_academicos;
create policy "usuarios leen periodos academicos"
  on public.periodos_academicos
  for select
  to authenticated
  using (true);

drop policy if exists "administradores gestionan periodos academicos" on public.periodos_academicos;
create policy "administradores gestionan periodos academicos"
  on public.periodos_academicos
  for all
  to authenticated
  using (public.es_administrador())
  with check (public.es_administrador());

insert into public.periodos_academicos (academic_year, period_number, name, start_date, end_date)
select
  y.yr,
  p.num,
  p.nm,
  make_date(y.yr, p.sm, p.sd),
  make_date(y.yr, p.em, p.ed)
from (select extract(year from current_date)::integer as yr) y
cross join (
  values
    (1, 'Periodo 1', 1, 15, 4, 5),
    (2, 'Periodo 2', 4, 6, 6, 25),
    (3, 'Periodo 3', 7, 1, 9, 20),
    (4, 'Periodo 4', 9, 21, 11, 30)
) as p(num, nm, sm, sd, em, ed)
on conflict (academic_year, period_number) do nothing;

-- 3. Configuración institucional y diseño personalizable de boletines (colores neutros por defecto)
create table if not exists public.configuracion_boletin (
  id integer primary key default 1 check (id = 1),
  school_name text not null default 'Gimnasio Moderno Americano',
  city text not null default 'Melgar, Tolima',
  phone text not null default '3102303897',
  subtitle text not null default 'Informe Periódico de Evaluación Académica',
  logo_url text,
  signature_url text,
  signer_title text not null default 'Rectoría / Coordinación Académica',
  show_signature boolean not null default true,
  guardian_access_enabled boolean not null default true,
  published_term text not null default '1' check (published_term in ('1', '2', '3', '4')),
  template_style text not null default 'classic' check (template_style in ('classic', 'sober', 'compact')),
  paper_color text not null default '#FAF8F0',
  header_color text not null default '#2F3542',
  header_text_color text not null default '#FFFFFF',
  border_color text not null default '#475569',
  accent_color text not null default '#334155',
  updated_at timestamptz not null default now()
);

alter table public.configuracion_boletin enable row level security;

drop policy if exists "usuarios leen configuracion boletin" on public.configuracion_boletin;
create policy "usuarios leen configuracion boletin"
  on public.configuracion_boletin
  for select
  to authenticated
  using (true);

drop policy if exists "administradores gestionan configuracion boletin" on public.configuracion_boletin;
create policy "administradores gestionan configuracion boletin"
  on public.configuracion_boletin
  for all
  to authenticated
  using (public.es_administrador())
  with check (public.es_administrador());

insert into public.configuracion_boletin (id)
values (1)
on conflict (id) do nothing;

-- 4. Bucket de Storage para Logo PNG y Firma PNG institucionales
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('institucion-assets', 'institucion-assets', true, 2097152, array['image/png'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "institucion_assets_public_read" on storage.objects;
create policy "institucion_assets_public_read"
  on storage.objects
  for select
  to public
  using (bucket_id = 'institucion-assets');

drop policy if exists "institucion_assets_admin_insert" on storage.objects;
create policy "institucion_assets_admin_insert"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'institucion-assets' and public.es_administrador());

drop policy if exists "institucion_assets_admin_update" on storage.objects;
create policy "institucion_assets_admin_update"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'institucion-assets' and public.es_administrador())
  with check (bucket_id = 'institucion-assets' and public.es_administrador());

drop policy if exists "institucion_assets_admin_delete" on storage.objects;
create policy "institucion_assets_admin_delete"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'institucion-assets' and public.es_administrador());

-- 5. RPC privado de ranking por salón: devuelve únicamente el puesto del estudiante consultado y total del curso
drop function if exists public.obtener_ranking_salon(uuid, integer);
create or replace function public.obtener_ranking_salon(
  p_student_id uuid,
  p_academic_year integer default null,
  p_period_number smallint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_class_group_id uuid;
  v_guardian_id uuid;
  v_year integer;
  v_total_students integer := 0;
  v_graded_students integer := 0;
  v_rank integer := null;
  v_student_avg numeric := null;
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  select e.class_group_id, e.guardian_id
  into v_class_group_id, v_guardian_id
  from public.estudiantes e
  where e.id = p_student_id;

  if v_class_group_id is null then
    raise exception 'Estudiante no encontrado';
  end if;

  if not (
    public.es_administrador()
    or v_guardian_id = v_uid
    or exists (
      select 1
      from public.asignaciones_docentes a
      where a.teacher_id = v_uid
        and a.class_group_id = v_class_group_id
    )
  ) then
    raise exception 'No autorizado para consultar el puesto de este estudiante';
  end if;

  select coalesce(
    p_academic_year,
    (select max(academic_year) from public.periodos_academicos),
    extract(year from current_date)::integer
  )
  into v_year;

  select count(*)::int
  into v_total_students
  from public.estudiantes e
  where e.class_group_id = v_class_group_id
    and (e.status = 'active' or e.id = p_student_id);

  with classmates as (
    select e.id as student_id
    from public.estudiantes e
    where e.class_group_id = v_class_group_id
      and (e.status = 'active' or e.id = p_student_id)
  ),
  graded_tasks as (
    select
      cm.student_id,
      t.subject_id,
      pa.period_number,
      case
        when c.score is not null then c.score::numeric
        when upper(btrim(coalesce(c.letter_grade, ''))) = 'A' then 5.0::numeric
        when upper(btrim(coalesce(c.letter_grade, ''))) = 'B' then 4.0::numeric
        when upper(btrim(coalesce(c.letter_grade, ''))) = 'C' then 3.0::numeric
        when upper(btrim(coalesce(c.letter_grade, ''))) = 'D' then 2.0::numeric
        when upper(btrim(coalesce(c.letter_grade, ''))) = 'F' then 1.0::numeric
        else null::numeric
      end as numeric_val
    from classmates cm
    join public.calificaciones c on c.student_id = cm.student_id
    join public.tareas t on t.id = c.assignment_id
    left join public.periodos_academicos pa
      on pa.academic_year = v_year
     and coalesce(t.due_date, (t.assigned_at at time zone 'UTC')::date) between pa.start_date and pa.end_date
    where t.class_group_id = v_class_group_id
      and (
        case
          when p_period_number is not null and p_period_number between 1 and 3
            then pa.period_number is not null and pa.period_number <= p_period_number
          else (
            (pa.period_number is not null and pa.period_number <= 4)
            or extract(year from coalesce(t.due_date, (t.assigned_at at time zone 'UTC')::date))::integer = v_year
          )
        end
      )
  ),
  clean_grades as (
    select * from graded_tasks where numeric_val is not null
  ),
  subject_period_avgs as (
    select
      student_id,
      subject_id,
      coalesce(period_number, 0) as period_bucket,
      avg(numeric_val) as period_avg
    from clean_grades
    group by student_id, subject_id, coalesce(period_number, 0)
  ),
  subject_avgs as (
    select
      student_id,
      subject_id,
      case
        when count(*) filter (where period_bucket > 0) > 0
          then avg(period_avg) filter (where period_bucket > 0)
        else avg(period_avg)
      end as subject_avg
    from subject_period_avgs
    group by student_id, subject_id
  ),
  student_avgs as (
    select
      student_id,
      avg(subject_avg) as overall_avg
    from subject_avgs
    group by student_id
  ),
  ranked as (
    select
      student_id,
      overall_avg,
      rank() over (order by round(overall_avg, 4) desc) as rnk,
      count(*) over () as graded_cnt
    from student_avgs
  )
  select
    r.rnk::int,
    r.overall_avg,
    coalesce((select max(graded_cnt)::int from ranked), 0)
  into v_rank, v_student_avg, v_graded_students
  from ranked r
  where r.student_id = p_student_id;

  if v_graded_students = 0 then
    v_graded_students := 0;
  end if;

  return jsonb_build_object(
    'rank', v_rank,
    'total_students', coalesce(v_total_students, 0),
    'graded_students', coalesce(v_graded_students, 0),
    'average', case when v_student_avg is not null then round(v_student_avg, 2) else null end
  );
end;
$$;

revoke all on function public.obtener_ranking_salon(uuid, integer, smallint) from public, anon;
grant execute on function public.obtener_ranking_salon(uuid, integer, smallint) to authenticated;

-- 6. RPC atómico para aplicar horarios generados automáticamente sin tocar los recesos existentes
create or replace function public.reemplazar_horario_curso(
  p_class_group_id uuid,
  p_blocks jsonb
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted integer := 0;
begin
  if auth.uid() is null or not public.es_administrador() then
    raise exception 'Solo un administrador puede actualizar horarios automáticamente.';
  end if;

  if p_class_group_id is null then
    raise exception 'Identificador de curso requerido.';
  end if;

  delete from public.horarios
  where class_group_id = p_class_group_id
    and is_break = false;

  if jsonb_typeof(coalesce(p_blocks, '[]'::jsonb)) = 'array' and jsonb_array_length(coalesce(p_blocks, '[]'::jsonb)) > 0 then
    insert into public.horarios (
      class_group_id,
      subject_id,
      teacher_id,
      day_of_week,
      start_time,
      end_time,
      topic,
      is_break,
      label
    )
    select
      p_class_group_id,
      (elem->>'subject_id')::uuid,
      nullif(btrim(coalesce(elem->>'teacher_id', '')), '')::uuid,
      (elem->>'day_of_week')::smallint,
      (elem->>'start_time')::time,
      (elem->>'end_time')::time,
      nullif(btrim(coalesce(elem->>'topic', '')), ''),
      false,
      nullif(btrim(coalesce(elem->>'label', '')), '')
    from jsonb_array_elements(p_blocks) as elem;

    get diagnostics v_inserted = row_count;
  end if;

  return v_inserted;
end;
$$;

revoke all on function public.reemplazar_horario_curso(uuid, jsonb) from public, anon;
grant execute on function public.reemplazar_horario_curso(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
