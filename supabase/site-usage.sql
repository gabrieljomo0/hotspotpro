-- Sites visited per voucher (Vouchers → usage detail). Run once in the Supabase SQL editor.
-- Only the server (service role key) reads or writes these; RLS is on with no policies.

create table if not exists public.hotspotpro_site_usage (
  tenant_id  text        not null,
  username   text        not null,
  site       text        not null,
  hour       timestamptz not null,
  bytes_down bigint      not null default 0,
  bytes_up   bigint      not null default 0,
  minutes    integer     not null default 0,
  first_seen timestamptz not null,
  last_seen  timestamptz not null,
  primary key (tenant_id, username, site, hour)
);
create index if not exists hotspotpro_site_usage_hour on public.hotspotpro_site_usage (hour);

create table if not exists public.hotspotpro_voucher_devices (
  tenant_id  text        not null,
  username   text        not null,
  device     text        not null, -- the MAC, or the address when the MAC is not known
  mac        text        not null default '',
  ip         text        not null default '',
  router     text        not null default '',
  first_seen timestamptz not null,
  last_seen  timestamptz not null,
  primary key (tenant_id, username, device)
);

alter table public.hotspotpro_site_usage enable row level security;
alter table public.hotspotpro_voucher_devices enable row level security;

-- Adds to the totals (the server sends what was used since its last save).
create or replace function public.hp_add_site_usage(sites jsonb, seen jsonb)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.hotspotpro_site_usage as t (tenant_id, username, site, hour, bytes_down, bytes_up, minutes, first_seen, last_seen)
  select s->>'tenant_id', s->>'username', s->>'site', (s->>'hour')::timestamptz,
         coalesce((s->>'bytes_down')::bigint, 0), coalesce((s->>'bytes_up')::bigint, 0), coalesce((s->>'minutes')::int, 0),
         (s->>'first_seen')::timestamptz, (s->>'last_seen')::timestamptz
  from jsonb_array_elements(coalesce(sites, '[]'::jsonb)) s
  on conflict (tenant_id, username, site, hour) do update set
    bytes_down = t.bytes_down + excluded.bytes_down,
    bytes_up   = t.bytes_up + excluded.bytes_up,
    minutes    = least(60, t.minutes + excluded.minutes),
    first_seen = least(t.first_seen, excluded.first_seen),
    last_seen  = greatest(t.last_seen, excluded.last_seen);

  insert into public.hotspotpro_voucher_devices as d (tenant_id, username, device, mac, ip, router, first_seen, last_seen)
  select s->>'tenant_id', s->>'username', coalesce(nullif(s->>'mac', ''), s->>'ip', ''), coalesce(s->>'mac', ''), coalesce(s->>'ip', ''),
         coalesce(s->>'router', ''), (s->>'first_seen')::timestamptz, (s->>'last_seen')::timestamptz
  from jsonb_array_elements(coalesce(seen, '[]'::jsonb)) s
  on conflict (tenant_id, username, device) do update set
    ip        = excluded.ip,
    router    = excluded.router,
    last_seen = greatest(d.last_seen, excluded.last_seen),
    first_seen = least(d.first_seen, excluded.first_seen);
$$;

revoke all on function public.hp_add_site_usage(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.hp_add_site_usage(jsonb, jsonb) to service_role;
