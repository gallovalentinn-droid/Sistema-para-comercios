-- Solo soporte desde SQL. No almacenar texto libre, rutas, datos de caja ni mensajes de excepción.
create table public.diagnosticos_apertura (
  comercio_id uuid not null references public.comercios(id) on delete cascade,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  recibido timestamptz not null default statement_timestamp(),
  minuto bigint not null default floor(extract(epoch from statement_timestamp())/60),
  revision integer not null check (revision between 129 and 999999),
  etapa text not null check (etapa in ('inicio','sesion','datos','sincronizacion','dispositivo','interfaz','lista','error')),
  motivo text not null check (motivo in ('vacia','demora','excepcion')),
  tipo text not null check (tipo in ('TypeError','ReferenceError','RangeError','SyntaxError','QuotaExceededError','AbortError','SecurityError','otro')),
  vista text not null check (vista in ('vender','productos','resumen','caja','compras','fiado','config','movimientos','combos','promociones','vencimientos','soporte','otra')),
  conectado boolean not null,
  primary key (comercio_id,usuario_id,minuto)
);
alter table public.diagnosticos_apertura enable row level security;
revoke all on public.diagnosticos_apertura from public, anon, authenticated;
grant insert (comercio_id,revision,etapa,motivo,tipo,vista,conectado)
  on public.diagnosticos_apertura to authenticated;
create policy registrar_apertura on public.diagnosticos_apertura for insert to authenticated
with check (usuario_id=(select auth.uid()) and exists (
  select from public.comercio_miembros m where m.comercio_id=diagnosticos_apertura.comercio_id
    and m.user_id=(select auth.uid()) and m.activo and m.revoked_at is null
));
