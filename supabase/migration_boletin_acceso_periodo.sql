-- ============================================================================
-- Project Nataly — Actualización de Control de Acceso y Período Publicado
-- en Boletines para Acudientes (Idempotente)
-- ============================================================================

-- 1. Nuevas columnas en configuracion_boletin:
--    • guardian_access_enabled: habilita o esconde la opción "Boletín" en el menú del acudiente
--    • published_term: define qué corte ven los acudientes ('1', '2', '3' o '4') de forma acumulativa 1..N
alter table public.configuracion_boletin
  add column if not exists guardian_access_enabled boolean not null default true;

alter table public.configuracion_boletin
  add column if not exists published_term text not null default '1';

update public.configuracion_boletin
set published_term = '4'
where published_term = 'all' or published_term not in ('1', '2', '3', '4');

alter table public.configuracion_boletin
  drop constraint if exists configuracion_boletin_published_term_check;

alter table public.configuracion_boletin
  add constraint configuracion_boletin_published_term_check
  check (published_term in ('1', '2', '3', '4'));

-- 2. Actualizar RPC obtener_ranking_salon para soportar ranking por período específico (p_period_number)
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

-- 3. Habilitar Realtime en configuracion_boletin y periodos_academicos para reactividad instantánea
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'configuracion_boletin'
    ) then
      alter publication supabase_realtime add table public.configuracion_boletin;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'periodos_academicos'
    ) then
      alter publication supabase_realtime add table public.periodos_academicos;
    end if;
  end if;
end
$$;

notify pgrst, 'reload schema';
