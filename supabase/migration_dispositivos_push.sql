-- ==============================================================================
-- MIGRACIÓN: DISPOSITIVOS PUSH (FCM) PARA NOTIFICACIONES EN SEGUNDO PLANO
-- ==============================================================================
-- Almacena tokens de Firebase Cloud Messaging por dispositivo e implementa
-- funciones RPC seguras para registrar/desactivar dispositivos al iniciar o
-- cerrar sesión explícitamente en la app Android.

create table if not exists public.dispositivos_push (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.perfiles(id) on delete cascade,
  role text not null check (role in ('admin', 'teacher', 'guardian')),
  token text not null unique,
  platform text not null default 'android' check (platform in ('android', 'ios', 'web')),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_dispositivos_push_user_enabled
  on public.dispositivos_push(user_id)
  where enabled = true;

alter table public.dispositivos_push enable row level security;

drop policy if exists "usuarios leen sus dispositivos push" on public.dispositivos_push;
create policy "usuarios leen sus dispositivos push"
  on public.dispositivos_push
  for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "usuarios registran sus dispositivos push" on public.dispositivos_push;
create policy "usuarios registran sus dispositivos push"
  on public.dispositivos_push
  for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "usuarios actualizan sus dispositivos push" on public.dispositivos_push;
create policy "usuarios actualizan sus dispositivos push"
  on public.dispositivos_push
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "usuarios eliminan sus dispositivos push" on public.dispositivos_push;
create policy "usuarios eliminan sus dispositivos push"
  on public.dispositivos_push
  for delete
  to authenticated
  using (user_id = auth.uid());

-- Registra o reasigna el token FCM al usuario autenticado actual.
-- Permite que si otra persona inicia sesión en el mismo teléfono, el token
-- pase al nuevo usuario sin filtrar notificaciones de la cuenta anterior.
create or replace function public.registrar_dispositivo_push(
  p_token text,
  p_role text,
  p_platform text default 'android'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean_token text := btrim(coalesce(p_token, ''));
  v_clean_role text := btrim(coalesce(p_role, ''));
  v_clean_platform text := coalesce(nullif(btrim(coalesce(p_platform, '')), ''), 'android');
begin
  if v_user_id is null then
    raise exception 'No autenticado';
  end if;

  if v_clean_token = '' then
    raise exception 'Token push vacío';
  end if;

  if v_clean_role not in ('teacher', 'guardian') then
    raise exception 'Rol no habilitado para notificaciones push móviles';
  end if;

  if v_clean_platform not in ('android', 'ios', 'web') then
    v_clean_platform := 'android';
  end if;

  insert into public.dispositivos_push (user_id, role, token, platform, enabled, updated_at)
  values (v_user_id, v_clean_role, v_clean_token, v_clean_platform, true, now())
  on conflict (token) do update set
    user_id = excluded.user_id,
    role = excluded.role,
    platform = excluded.platform,
    enabled = true,
    updated_at = now();
end;
$$;

revoke all on function public.registrar_dispositivo_push(text, text, text) from public;
grant execute on function public.registrar_dispositivo_push(text, text, text) to authenticated;

-- Desactiva el dispositivo únicamente cuando el usuario cierra sesión explícitamente.
-- No se llama en cierres por inactividad de 5 minutos para seguir recibiendo avisos.
create or replace function public.desactivar_dispositivo_push(p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean_token text := btrim(coalesce(p_token, ''));
begin
  if v_user_id is null or v_clean_token = '' then
    return;
  end if;

  update public.dispositivos_push
     set enabled = false,
         updated_at = now()
   where token = v_clean_token
     and user_id = v_user_id;
end;
$$;

revoke all on function public.desactivar_dispositivo_push(text) from public;
grant execute on function public.desactivar_dispositivo_push(text) to authenticated;

-- ==============================================================================
-- CONFIGURACIÓN DEL DATABASE WEBHOOK EN SUPABASE DASHBOARD:
-- 1. Ir a Database -> Webhooks -> Create a new hook
-- 2. Table: public.notificaciones | Events: INSERT
-- 3. Type: Supabase Edge Functions -> Function: enviar-push-fcm
-- 4. HTTP Header recomendado: x-webhook-secret: <tu secreto PUSH_WEBHOOK_SECRET>
-- ==============================================================================

notify pgrst, 'reload schema';
