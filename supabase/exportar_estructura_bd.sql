-- ==============================================================================
-- SCRIPT DE EXPORTACIÓN / AUDITORÍA COMPLETA DE LA BASE DE DATOS (SUPABASE)
-- ==============================================================================
-- Instrucciones:
-- 1. Pega este script en el SQL Editor de Supabase y haz clic en "Run".
-- 2. En el panel de resultados ("Results"), haz clic en el botón "Export" ->
--    "Copy as JSON" (o copia el contenido de la celda `estructura_bd`).
-- 3. Pégalo en el chat para analizar la estructura real y generar la limpieza
--    y optimización exacta de tu base de datos.
-- ==============================================================================

select jsonb_pretty(
  jsonb_build_object(
    'exported_at', now(),

    -- 1. Tablas del esquema public, estado de RLS y estimación de filas
    'tables', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'table_name', c.relname,
          'rls_enabled', c.relrowsecurity,
          'rls_forced', c.relforcerowsecurity,
          'replica_identity', c.relreplident,
          'estimated_rows', greatest(c.reltuples::bigint, 0),
          'columns', (
            select coalesce(jsonb_agg(
              jsonb_build_object(
                'column_name', col.column_name,
                'ordinal_position', col.ordinal_position,
                'data_type', col.data_type,
                'udt_name', col.udt_name,
                'is_nullable', col.is_nullable,
                'column_default', col.column_default
              ) order by col.ordinal_position
            ), '[]'::jsonb)
            from information_schema.columns col
            where col.table_schema = 'public'
              and col.table_name = c.relname
          )
        ) order by c.relname
      ), '[]'::jsonb)
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relkind = 'r'
    ),

    -- 2. Vistas en public
    'views', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'view_name', v.table_name,
          'definition', v.view_definition
        ) order by v.table_name
      ), '[]'::jsonb)
      from information_schema.views v
      where v.table_schema = 'public'
    ),

    -- 3. Tipos ENUM personalizados en public
    'enums', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'enum_name', t.typname,
          'values', (
            select jsonb_agg(e.enumlabel order by e.enumsortorder)
            from pg_enum e
            where e.enumtypid = t.oid
          )
        ) order by t.typname
      ), '[]'::jsonb)
      from pg_type t
      join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = 'public'
        and t.typtype = 'e'
    ),

    -- 4. Constraints (PK, FK, UNIQUE, CHECK) en public
    'constraints', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'table_name', rel.relname,
          'constraint_name', con.conname,
          'constraint_type', con.contype,
          'definition', pg_get_constraintdef(con.oid)
        ) order by rel.relname, con.conname
      ), '[]'::jsonb)
      from pg_constraint con
      join pg_class rel on rel.oid = con.conrelid
      join pg_namespace nsp on nsp.oid = rel.relnamespace
      where nsp.nspname = 'public'
    ),

    -- 5. Índices en public
    'indexes', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'table_name', i.tablename,
          'index_name', i.indexname,
          'definition', i.indexdef
        ) order by i.tablename, i.indexname
      ), '[]'::jsonb)
      from pg_indexes i
      where i.schemaname = 'public'
    ),

    -- 6. Triggers en public y auth
    'triggers', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'schema_name', n.nspname,
          'table_name', c.relname,
          'trigger_name', t.tgname,
          'enabled', t.tgenabled,
          'definition', pg_get_triggerdef(t.oid)
        ) order by n.nspname, c.relname, t.tgname
      ), '[]'::jsonb)
      from pg_trigger t
      join pg_class c on c.oid = t.tgrelid
      join pg_namespace n on n.oid = c.relnamespace
      where not t.tgisinternal
        and n.nspname in ('public', 'auth')
    ),

    -- 7. Funciones y RPCs en public
    'functions', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'function_name', p.proname,
          'arguments', pg_get_function_identity_arguments(p.oid),
          'return_type', pg_get_function_result(p.oid),
          'security_definer', p.prosecdef,
          'volatility', p.provolatile,
          'config', p.proconfig,
          'acl', p.proacl::text,
          'definition', pg_get_functiondef(p.oid)
        ) order by p.proname
      ), '[]'::jsonb)
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.prokind = 'f'
    ),

    -- 8. Políticas RLS en public
    'rls_policies', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'table_name', pol.tablename,
          'policy_name', pol.policyname,
          'permissive', pol.permissive,
          'roles', pol.roles,
          'cmd', pol.cmd,
          'using_expr', pol.qual,
          'with_check_expr', pol.with_check
        ) order by pol.tablename, pol.policyname
      ), '[]'::jsonb)
      from pg_policies pol
      where pol.schemaname = 'public'
    ),

    -- 9. Tablas suscritas a Supabase Realtime
    'realtime_tables', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'schema_name', pt.schemaname,
          'table_name', pt.tablename
        ) order by pt.tablename
      ), '[]'::jsonb)
      from pg_publication_tables pt
      where pt.pubname = 'supabase_realtime'
    )
  )
) as estructura_bd;

