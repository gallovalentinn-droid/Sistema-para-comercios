-- FIN1: proyección privada y reconstruible del Resumen financiero (diccionario fin-dic-v1).
-- Etapa 1 del plan fintech (docs/superpowers/plans/2026-12-03-base-de-datos-fintech.md).
-- CANDIDATO LOCAL: no está aplicado en producción y no lo usa ninguna pantalla todavía.
-- Fuentes: ventas, venta_pagos, venta_anulaciones, pagos_fiado, egresos, egreso_reversiones,
-- fiado_cargos, fiado_aplicaciones, ajustes_fiado y mp_private.receipts. No modifica ninguna fuente.
begin;

do $$ begin
  if to_regclass('mp_private.receipts') is null then raise exception 'FIN1_REQUIERE_MP_PRIVATE'; end if;
  if to_regprocedure('private.business_date(uuid,timestamptz)') is null then raise exception 'FIN1_REQUIERE_BUSINESS_DATE'; end if;
end $$;

create schema if not exists fin_private;
revoke all on schema fin_private from public, anon, authenticated;

-- Contribución: una fila por (comercio, fuente, id_origen, componente).
create table if not exists fin_private.contribuciones (
  comercio_id uuid not null,
  fuente text not null,
  id_origen text not null,
  componente text not null,
  metrica text not null,
  dia date not null,
  monto numeric not null,
  forma text,
  categoria text,
  estado_conc text not null,
  fecha_efectiva timestamptz,
  recibido_at timestamptz,
  version text not null,
  primary key (comercio_id, fuente, id_origen, componente),
  constraint fin_contrib_fuente check (fuente in ('venta','venta_pago','pago_fiado','egreso','mp_recibo')),
  constraint fin_contrib_metrica check (metrica in ('vendido','anulada','cobrado','fiado_nuevo','cobro_fiado',
    'egreso_operativo','retiro','compensacion_fiado','mp_a_revisar')),
  constraint fin_contrib_estado check (estado_conc in ('no_aplica','verificado_mp','manual','a_revisar','sin_clasificar'))
);
create index if not exists fin_contrib_dia on fin_private.contribuciones (comercio_id, dia, metrica);

create table if not exists fin_private.diario (
  comercio_id uuid not null,
  dia date not null,
  tickets integer not null,
  vendido numeric not null,
  anuladas integer not null,
  anulado numeric not null,
  fiado_nuevo numeric not null,
  cobrado_efectivo numeric not null,
  cobrado_transferencia numeric not null,
  cobrado_tarjeta numeric not null,
  cobrado_otro numeric not null,
  cobros_fiado numeric not null,
  compensaciones_fiado numeric not null,
  egresos_operativos numeric not null,
  egresos_sin_clasificar numeric not null,
  retiros numeric not null,
  verificado_mp numeric not null,
  transferencias_manuales numeric not null,
  mp_a_revisar integer not null,
  ventas_tardias integer not null,
  calculado_at timestamptz not null,
  version text not null,
  primary key (comercio_id, dia)
);

create table if not exists fin_private.dias_pendientes (
  comercio_id uuid not null,
  dia date not null,
  motivo text not null,
  marcado_at timestamptz not null default now(),
  primary key (comercio_id, dia)
);

create table if not exists fin_private.cursores (
  comercio_id uuid not null,
  fuente text not null,
  marca_at timestamptz not null,
  marca_id uuid not null,
  actualizado_at timestamptz not null default now(),
  primary key (comercio_id, fuente)
);

create table if not exists fin_private.estado (
  comercio_id uuid primary key,
  historia_desde date,
  corte_at timestamptz,
  ultimo_lote_at timestamptz,
  version text not null
);

create table if not exists fin_private.estado_cotejo (
  comercio_id uuid primary key,
  ultimo_cotejo_at timestamptz not null
);

alter table fin_private.contribuciones enable row level security;
alter table fin_private.diario enable row level security;
alter table fin_private.dias_pendientes enable row level security;
alter table fin_private.cursores enable row level security;
alter table fin_private.estado enable row level security;
alter table fin_private.estado_cotejo enable row level security;

-- ---------------------------------------------------------------- reglas puras
create or replace function fin_private.version() returns text
language sql immutable set search_path = '' as $$ select 'fin-dic-v1'::text $$;

create or replace function fin_private.norm(p text) returns text
language sql immutable set search_path = '' as $$
  select btrim(translate(lower(coalesce(p, '')), 'áéíóúüñ', 'aeiouun'))
$$;

-- Misma familia de prefijos que esEgresoOperativo/MOTIVOS_EGRESO de beta/index.html.
create or replace function fin_private.categoria_egreso(p_motivo text) returns text
language sql immutable set search_path = '' as $$
  select case
    when m like 'compensacion de pago fiado%' then 'compensacion_fiado'
    when m like 'retiro del dueno%' then 'retiro'
    when m like 'pago a proveedor%' then 'proveedor'
    when m like 'devolucion de venta%' then 'devolucion'
    when m like '%sueldo%' then 'sueldos'
    when m like 'servicios%' then 'servicios'
    when m like 'alquiler%' then 'alquiler'
    when m like 'compra de insumos%' then 'insumos'
    when m like 'gastos varios%' then 'varios'
    else 'sin_clasificar' end
  from (select fin_private.norm(p_motivo) as m) x
$$;

create or replace function fin_private.ts_seguro(p text) returns timestamptz
language plpgsql stable set search_path = '' as $$
begin
  if p is null or p !~ '^\d{4}-\d{2}-\d{2}' then return null; end if;
  return p::timestamptz;
exception when others then return null;
end $$;

create or replace function fin_private.centavos(p text) returns numeric
language sql immutable set search_path = '' as $$
  select case when p ~ '^[0-9]{1,15}$' then p::numeric end
$$;

-- ------------------------------------------------- cálculo de un día (sin escribir)
create or replace function fin_private.contribuciones_dia(p_comercio uuid, p_dia date)
returns setof fin_private.contribuciones
language sql stable security definer set search_path = '' as $$
with v as (
  select v.id, v.legacy_id, v.total, v.occurred_at_device, v.received_at_server,
         exists (select 1 from public.venta_anulaciones a
                  where a.comercio_id = v.comercio_id and a.venta_id = v.id) as anulada
    from public.ventas v
   where v.comercio_id = p_comercio and v.business_date = p_dia
),
p as (
  select vp.id, vp.venta_id, vp.forma, vp.monto, v.occurred_at_device, v.received_at_server
    from public.venta_pagos vp
    join v on v.id = vp.venta_id
   where vp.comercio_id = p_comercio and not v.anulada
),
r as (
  select r.account, r.payment, fin_private.centavos(r.data->>'amountCents') as cents,
         fin_private.ts_seguro(r.data->>'verifiedAt') as verified_at,
         vv.id as venta_id, vv.business_date as venta_dia,
         (vv.id is not null and exists (select 1 from public.venta_anulaciones a
            where a.comercio_id = p_comercio and a.venta_id = vv.id)) as venta_anulada
    from mp_private.receipts r
    left join public.ventas vv on vv.comercio_id = p_comercio and vv.legacy_id = r.sale
   where r.commerce = p_comercio
),
r_num as (
  select r.*, row_number() over (partition by r.venta_id, r.cents order by r.account, r.payment) as rn
    from r where r.venta_id is not null and not r.venta_anulada and r.cents is not null
),
p_num as (
  select p.id, p.venta_id, round(p.monto * 100) as cents,
         row_number() over (partition by p.venta_id, round(p.monto * 100) order by p.id) as rn
    from p where p.forma = 'transferencia'
),
match as (
  select pn.id as pago_id, rn.account, rn.payment
    from p_num pn
    join r_num rn on rn.venta_id = pn.venta_id and rn.cents = pn.cents and rn.rn = pn.rn
)
select p_comercio, 'venta', v.id::text, 'total',
       case when v.anulada then 'anulada' else 'vendido' end,
       p_dia, v.total, null::text, null::text, 'no_aplica',
       v.occurred_at_device, v.received_at_server, fin_private.version()
  from v
union all
select p_comercio, 'venta_pago', p.id::text, 'pago',
       case when p.forma = 'fiado' then 'fiado_nuevo' else 'cobrado' end,
       p_dia, p.monto, p.forma, null,
       case when p.forma <> 'transferencia' then 'no_aplica'
            when exists (select 1 from match m where m.pago_id = p.id) then 'verificado_mp'
            else 'manual' end,
       p.occurred_at_device, p.received_at_server, fin_private.version()
  from p
union all
select p_comercio, 'pago_fiado', f.id::text, 'pago', 'cobro_fiado',
       p_dia, f.monto, f.forma, null, 'no_aplica',
       f.occurred_at_device, f.received_at_server, fin_private.version()
  from public.pagos_fiado f
 where f.comercio_id = p_comercio and f.business_date = p_dia
union all
select p_comercio, 'egreso', e.id::text, 'egreso',
       case k.c when 'retiro' then 'retiro' when 'compensacion_fiado' then 'compensacion_fiado'
                else 'egreso_operativo' end,
       p_dia, e.monto, e.forma, k.c,
       case when k.c = 'sin_clasificar' then 'sin_clasificar' else 'no_aplica' end,
       e.occurred_at_device, e.received_at_server, fin_private.version()
  from public.egresos e
 cross join lateral (select fin_private.categoria_egreso(e.motivo) as c) k
 where e.comercio_id = p_comercio and e.business_date = p_dia
   and not exists (select 1 from public.egreso_reversiones x
                    where x.comercio_id = e.comercio_id and x.egreso_id = e.id)
union all
select p_comercio, 'mp_recibo', r.account::text || ':' || r.payment,
       case when r.venta_id is null then 'sin_venta'
            when r.venta_anulada then 'venta_anulada'
            when r.cents is null then 'importe_ilegible'
            else 'sin_pago_coincidente' end,
       'mp_a_revisar', p_dia, round(coalesce(r.cents, 0) / 100, 2), 'transferencia', null, 'a_revisar',
       r.verified_at, null, fin_private.version()
  from r
 where coalesce(r.venta_dia, case when r.verified_at is not null
                                  then private.business_date(p_comercio, r.verified_at) end) = p_dia
   and not exists (select 1 from match m where m.account = r.account and m.payment = r.payment)
$$;

create or replace function fin_private.diario_calc(p_comercio uuid, p_dia date)
returns fin_private.diario
language sql stable security definer set search_path = '' as $$
  select p_comercio, p_dia,
    (count(*) filter (where c.metrica = 'vendido'))::integer,
    coalesce(sum(c.monto) filter (where c.metrica = 'vendido'), 0),
    (count(*) filter (where c.metrica = 'anulada'))::integer,
    coalesce(sum(c.monto) filter (where c.metrica = 'anulada'), 0),
    coalesce(sum(c.monto) filter (where c.metrica = 'fiado_nuevo'), 0),
    coalesce(sum(c.monto) filter (where c.metrica = 'cobrado' and c.forma = 'efectivo'), 0),
    coalesce(sum(c.monto) filter (where c.metrica = 'cobrado' and c.forma = 'transferencia'), 0),
    coalesce(sum(c.monto) filter (where c.metrica = 'cobrado' and c.forma = 'tarjeta'), 0),
    coalesce(sum(c.monto) filter (where c.metrica = 'cobrado'
                                    and c.forma not in ('efectivo','transferencia','tarjeta')), 0),
    coalesce(sum(c.monto) filter (where c.metrica = 'cobro_fiado'), 0),
    coalesce(sum(c.monto) filter (where c.metrica = 'compensacion_fiado'), 0),
    coalesce(sum(c.monto) filter (where c.metrica = 'egreso_operativo'), 0),
    coalesce(sum(c.monto) filter (where c.metrica = 'egreso_operativo' and c.estado_conc = 'sin_clasificar'), 0),
    coalesce(sum(c.monto) filter (where c.metrica = 'retiro'), 0),
    coalesce(sum(c.monto) filter (where c.metrica = 'cobrado' and c.estado_conc = 'verificado_mp'), 0),
    coalesce(sum(c.monto) filter (where c.metrica = 'cobrado' and c.estado_conc = 'manual'), 0),
    (count(*) filter (where c.metrica = 'mp_a_revisar'))::integer,
    (select count(*)::integer from public.ventas v
      where v.comercio_id = p_comercio and v.business_date = p_dia
        and v.received_at_server - v.occurred_at_device > interval '1 hour'),
    now(), fin_private.version()
  from fin_private.contribuciones c
  where c.comercio_id = p_comercio and c.dia = p_dia
$$;

-- ------------------------------------------------------------ escritura de un día
create or replace function fin_private.agregar_dia(p_comercio uuid, p_dia date) returns void
language plpgsql security definer set search_path = '' as $$
declare d fin_private.diario;
begin
  if not exists (select 1 from fin_private.contribuciones where comercio_id = p_comercio and dia = p_dia) then
    delete from fin_private.diario where comercio_id = p_comercio and dia = p_dia;
    return;
  end if;
  d := fin_private.diario_calc(p_comercio, p_dia);
  insert into fin_private.diario values (d.*)
  on conflict (comercio_id, dia) do update set
    tickets = excluded.tickets, vendido = excluded.vendido, anuladas = excluded.anuladas,
    anulado = excluded.anulado, fiado_nuevo = excluded.fiado_nuevo,
    cobrado_efectivo = excluded.cobrado_efectivo, cobrado_transferencia = excluded.cobrado_transferencia,
    cobrado_tarjeta = excluded.cobrado_tarjeta, cobrado_otro = excluded.cobrado_otro,
    cobros_fiado = excluded.cobros_fiado, compensaciones_fiado = excluded.compensaciones_fiado,
    egresos_operativos = excluded.egresos_operativos, egresos_sin_clasificar = excluded.egresos_sin_clasificar,
    retiros = excluded.retiros, verificado_mp = excluded.verificado_mp,
    transferencias_manuales = excluded.transferencias_manuales, mp_a_revisar = excluded.mp_a_revisar,
    ventas_tardias = excluded.ventas_tardias, calculado_at = excluded.calculado_at, version = excluded.version;
end $$;

create or replace function fin_private.recalcular_dia(p_comercio uuid, p_dia date) returns void
language plpgsql security definer set search_path = '' as $$
declare v_otro date;
begin
  if to_regclass('pg_temp.fin_tmp_contrib') is null then
    create temporary table fin_tmp_contrib (like fin_private.contribuciones) on commit drop;
  end if;
  truncate pg_temp.fin_tmp_contrib;
  insert into pg_temp.fin_tmp_contrib select * from fin_private.contribuciones_dia(p_comercio, p_dia);

  -- Una operación que cambió de día se mueve; su día anterior se vuelve a agregar.
  for v_otro in
    delete from fin_private.contribuciones c using pg_temp.fin_tmp_contrib n
     where c.comercio_id = p_comercio and c.dia <> p_dia and c.fuente = n.fuente
       and c.id_origen = n.id_origen and c.componente = n.componente
    returning c.dia
  loop
    perform fin_private.agregar_dia(p_comercio, v_otro);
  end loop;

  delete from fin_private.contribuciones where comercio_id = p_comercio and dia = p_dia;
  insert into fin_private.contribuciones select * from pg_temp.fin_tmp_contrib;
  perform fin_private.agregar_dia(p_comercio, p_dia);
end $$;

-- -------------------------------------------------------------- detección de cambios
-- Cursor estable por fuente: (marca del servidor, id). La marca no garantiza el orden de commit:
-- fin_private.cotejar() recalcula un rango acotado para detectar huecos.
create or replace function fin_private.fuentes()
returns table (fuente text, origen text, marca text, dia text)
language sql immutable set search_path = '' as $$
  values
    ('ventas', 'public.ventas t', 't.received_at_server', 't.business_date'),
    ('venta_pagos', 'public.venta_pagos t join public.ventas v on v.comercio_id = t.comercio_id and v.id = t.venta_id',
       't.created_at', 'v.business_date'),
    ('venta_anulaciones', 'public.venta_anulaciones t join public.ventas v on v.comercio_id = t.comercio_id and v.id = t.venta_id',
       't.created_at', 'v.business_date'),
    ('pagos_fiado', 'public.pagos_fiado t', 't.received_at_server', 't.business_date'),
    ('egresos', 'public.egresos t', 't.received_at_server', 't.business_date'),
    ('egreso_reversiones', 'public.egreso_reversiones t join public.egresos v on v.comercio_id = t.comercio_id and v.id = t.egreso_id',
       't.created_at', 'v.business_date')
$$;

create or replace function fin_private.marcar_cambios(p_comercio uuid, p_limite integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  f record; v_at timestamptz; v_id uuid; v_n integer; v_ult_at timestamptz; v_ult_id uuid;
  v_lleno boolean := false; v_filas integer := 0; v_hoy date;
begin
  for f in select * from fin_private.fuentes() loop
    select c.marca_at, c.marca_id into v_at, v_id
      from fin_private.cursores c where c.comercio_id = p_comercio and c.fuente = f.fuente;
    v_at := coalesce(v_at, '-infinity'::timestamptz);
    v_id := coalesce(v_id, '00000000-0000-0000-0000-000000000000'::uuid);
    execute format($q$
      with lote as (
        select %1$s as marca, t.id, %2$s as dia from %3$s
         where t.comercio_id = $1 and (%1$s, t.id) > ($2, $3)
         order by %1$s, t.id limit $4),
      ins as (
        insert into fin_private.dias_pendientes (comercio_id, dia, motivo)
        select distinct $1, l.dia, $5 from lote l where l.dia is not null
        on conflict (comercio_id, dia) do nothing)
      select count(*)::integer, (array_agg(marca order by marca desc, id desc))[1],
             (array_agg(id order by marca desc, id desc))[1]
        from lote$q$, f.marca, f.dia, f.origen)
      into v_n, v_ult_at, v_ult_id
      using p_comercio, v_at, v_id, p_limite, f.fuente;
    if v_n > 0 then
      insert into fin_private.cursores (comercio_id, fuente, marca_at, marca_id, actualizado_at)
      values (p_comercio, f.fuente, v_ult_at, v_ult_id, now())
      on conflict (comercio_id, fuente) do update
        set marca_at = excluded.marca_at, marca_id = excluded.marca_id, actualizado_at = excluded.actualizado_at;
    end if;
    v_filas := v_filas + v_n;
    if v_n >= p_limite then v_lleno := true; end if;
  end loop;

  -- mp_private.receipts no tiene una marca del servidor: recálculo acotado de los últimos 3 días.
  if exists (select 1 from mp_private.receipts r where r.commerce = p_comercio) then
    v_hoy := private.business_date(p_comercio, now());
    insert into fin_private.dias_pendientes (comercio_id, dia, motivo)
    select p_comercio, d::date, 'mp_ventana' from generate_series(v_hoy - 2, v_hoy, interval '1 day') d
    on conflict (comercio_id, dia) do nothing;
  end if;
  return jsonb_build_object('filas', v_filas, 'lleno', v_lleno);
end $$;

create or replace function fin_private.recalcular_pendientes(p_comercio uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_dia date; v_n integer := 0;
begin
  for v_dia in select dia from fin_private.dias_pendientes where comercio_id = p_comercio order by dia loop
    perform fin_private.recalcular_dia(p_comercio, v_dia);
    v_n := v_n + 1;
  end loop;
  delete from fin_private.dias_pendientes where comercio_id = p_comercio;
  return v_n;
end $$;

-- Un lote: marcar, recalcular, mover cursores y corte, todo en la transacción del llamador.
create or replace function fin_private.procesar_lote(p_comercio uuid, p_limite integer default 500) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_marcas jsonb; v_dias integer; v_inicio timestamptz := now();
begin
  if p_comercio is null then raise exception 'FIN_COMERCIO_REQUERIDO'; end if;
  if p_limite is null or p_limite < 1 or p_limite > 5000 then raise exception 'FIN_LIMITE_INVALIDO'; end if;
  perform pg_advisory_xact_lock(hashtextextended('fin_private.lote:' || p_comercio::text, 0));
  v_marcas := fin_private.marcar_cambios(p_comercio, p_limite);
  v_dias := fin_private.recalcular_pendientes(p_comercio);
  -- Sin carga histórica previa los cursores parten de -infinity: la historia queda completa.
  insert into fin_private.estado as e (comercio_id, historia_desde, corte_at, ultimo_lote_at, version)
  values (p_comercio, '-infinity'::date, case when (v_marcas->>'lleno')::boolean then null else v_inicio end, now(),
          fin_private.version())
  on conflict (comercio_id) do update set
    corte_at = case when (v_marcas->>'lleno')::boolean then e.corte_at else excluded.corte_at end,
    ultimo_lote_at = excluded.ultimo_lote_at, version = excluded.version;
  return v_marcas || jsonb_build_object('dias', v_dias, 'pendiente', (v_marcas->>'lleno')::boolean);
end $$;

-- Carga histórica acotada: fija cursores en la marca actual y recalcula el rango pedido.
create or replace function fin_private.cargar_historia(p_comercio uuid, p_desde date, p_hasta date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f record; v_at timestamptz; v_id uuid; v_dias integer; v_inicio timestamptz := now();
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 400 then
    raise exception 'FIN_PERIODO_INVALIDO';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('fin_private.lote:' || p_comercio::text, 0));
  for f in select * from fin_private.fuentes() loop
    execute format('select %1$s, t.id from %2$s where t.comercio_id = $1 order by %1$s desc, t.id desc limit 1',
                   f.marca, f.origen) into v_at, v_id using p_comercio;
    if v_at is not null then
      insert into fin_private.cursores (comercio_id, fuente, marca_at, marca_id)
      values (p_comercio, f.fuente, v_at, v_id)
      on conflict (comercio_id, fuente) do update set marca_at = excluded.marca_at, marca_id = excluded.marca_id,
        actualizado_at = now();
    end if;
  end loop;
  insert into fin_private.dias_pendientes (comercio_id, dia, motivo)
  select p_comercio, d::date, 'historia' from generate_series(p_desde, p_hasta, interval '1 day') d
  on conflict (comercio_id, dia) do nothing;
  v_dias := fin_private.recalcular_pendientes(p_comercio);
  insert into fin_private.estado as e (comercio_id, historia_desde, corte_at, ultimo_lote_at, version)
  values (p_comercio, p_desde, v_inicio, now(), fin_private.version())
  on conflict (comercio_id) do update set
    historia_desde = least(coalesce(e.historia_desde, excluded.historia_desde), excluded.historia_desde),
    corte_at = excluded.corte_at, ultimo_lote_at = excluded.ultimo_lote_at, version = excluded.version;
  return jsonb_build_object('dias', v_dias);
end $$;

-- Cotejo acotado: recalcula en memoria y compara con lo guardado. p_reparar recalcula los días distintos.
create or replace function fin_private.cotejar(p_comercio uuid, p_desde date, p_hasta date, p_reparar boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_dia date; v_dif integer; v_dias date[] := '{}'; v_rev integer := 0;
begin
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 92 then
    raise exception 'FIN_PERIODO_INVALIDO';
  end if;
  if p_reparar then
    perform pg_advisory_xact_lock(hashtextextended('fin_private.lote:' || p_comercio::text, 0));
  end if;
  for v_dia in select d::date from generate_series(p_desde, p_hasta, interval '1 day') d loop
    v_rev := v_rev + 1;
    select count(*) into v_dif from (
      (select fuente, id_origen, componente, metrica, dia, monto, forma, categoria, estado_conc,
              fecha_efectiva, recibido_at, version
         from fin_private.contribuciones_dia(p_comercio, v_dia)
       except
       select fuente, id_origen, componente, metrica, dia, monto, forma, categoria, estado_conc,
              fecha_efectiva, recibido_at, version
         from fin_private.contribuciones where comercio_id = p_comercio and dia = v_dia)
      union all
      (select fuente, id_origen, componente, metrica, dia, monto, forma, categoria, estado_conc,
              fecha_efectiva, recibido_at, version
         from fin_private.contribuciones where comercio_id = p_comercio and dia = v_dia
       except
       select fuente, id_origen, componente, metrica, dia, monto, forma, categoria, estado_conc,
              fecha_efectiva, recibido_at, version
         from fin_private.contribuciones_dia(p_comercio, v_dia))
    ) x;
    if v_dif = 0 then
      -- El agregado guardado debe coincidir con sus contribuciones (sin contar calculado_at).
      if (case when exists (select 1 from fin_private.contribuciones c where c.comercio_id = p_comercio and c.dia = v_dia)
               then to_jsonb(fin_private.diario_calc(p_comercio, v_dia)) - 'calculado_at' end)
         is distinct from
         (select to_jsonb(x) - 'calculado_at' from fin_private.diario x where x.comercio_id = p_comercio and x.dia = v_dia)
      then v_dif := 1; end if;
    end if;
    if v_dif > 0 then
      v_dias := v_dias || v_dia;
      if p_reparar then perform fin_private.recalcular_dia(p_comercio, v_dia); end if;
    end if;
  end loop;
  return jsonb_build_object('dias_revisados', v_rev, 'dias_con_diferencia', to_jsonb(v_dias), 'reparado', p_reparar);
end $$;

-- Trabajo privado por comercio. El llamador puede pulsar con mayor frecuencia que el cotejo.
-- La reparación y la marca de éxito pertenecen a la misma transacción.
create or replace function fin_private.cotejo_periodico(p_comercio uuid, p_ventana integer default 30)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_inicio timestamptz;
  v_ultimo timestamptz;
  v_historia date;
  v_desde date;
  v_hasta date;
  v_resultado jsonb;
begin
  if p_comercio is null then raise exception 'FIN_COMERCIO_REQUERIDO'; end if;
  if p_ventana is null or p_ventana not between 1 and 92 then raise exception 'FIN_VENTANA_INVALIDA'; end if;

  if not pg_try_advisory_xact_lock(hashtextextended('fin_private.lote:' || p_comercio::text, 0)) then
    return jsonb_build_object('estado', 'ocupado');
  end if;

  select historia_desde into v_historia from fin_private.estado where comercio_id = p_comercio;
  if v_historia is null then return jsonb_build_object('estado', 'sin_cobertura'); end if;

  v_inicio := clock_timestamp();
  select ultimo_cotejo_at into v_ultimo from fin_private.estado_cotejo where comercio_id = p_comercio;
  if v_ultimo > v_inicio - interval '1 hour' then
    return jsonb_build_object('estado', 'vigente', 'ultimo_cotejo_at', v_ultimo);
  end if;

  v_hasta := private.business_date(p_comercio, v_inicio);
  v_desde := greatest(v_historia, v_hasta - (p_ventana - 1));
  if v_desde > v_hasta then return jsonb_build_object('estado', 'sin_cobertura'); end if;

  v_resultado := fin_private.cotejar(p_comercio, v_desde, v_hasta, true);
  v_ultimo := clock_timestamp();
  insert into fin_private.estado_cotejo (comercio_id, ultimo_cotejo_at) values (p_comercio, v_ultimo)
  on conflict (comercio_id) do update set ultimo_cotejo_at = excluded.ultimo_cotejo_at;
  return v_resultado || jsonb_build_object('estado', 'ejecutado', 'desde', v_desde, 'hasta', v_hasta,
                                           'ultimo_cotejo_at', v_ultimo);
end $$;

-- Modo comparación: cálculo independiente desde las tablas de negocio, sin usar contribuciones.
create or replace function fin_private.comparar_referencia(p_comercio uuid, p_desde date, p_hasta date)
returns table (dia date, campo text, proyeccion numeric, referencia numeric)
language sql stable security definer set search_path = '' as $$
with dias as (select d::date as dia from generate_series(p_desde, p_hasta, interval '1 day') d),
vv as (select v.*, exists (select 1 from public.venta_anulaciones a where a.comercio_id = v.comercio_id and a.venta_id = v.id) as an
         from public.ventas v where v.comercio_id = p_comercio and v.business_date between p_desde and p_hasta),
ee as (select e.* from public.egresos e
        where e.comercio_id = p_comercio and e.business_date between p_desde and p_hasta
          and not exists (select 1 from public.egreso_reversiones r where r.comercio_id = e.comercio_id and r.egreso_id = e.id)),
ref as (
  select d.dia,
    (select count(*) from vv where vv.business_date = d.dia and not vv.an)::numeric as tickets,
    coalesce((select sum(total) from vv where vv.business_date = d.dia and not vv.an), 0) as vendido,
    coalesce((select sum(vp.monto) from public.venta_pagos vp join vv on vv.id = vp.venta_id
               where vv.business_date = d.dia and not vv.an and vp.forma = 'fiado'), 0) as fiado_nuevo,
    coalesce((select sum(vp.monto) from public.venta_pagos vp join vv on vv.id = vp.venta_id
               where vv.business_date = d.dia and not vv.an and vp.forma <> 'fiado'), 0) as cobrado_ventas,
    coalesce((select sum(f.monto) from public.pagos_fiado f
               where f.comercio_id = p_comercio and f.business_date = d.dia), 0) as cobros_fiado,
    coalesce((select sum(monto) from ee where ee.business_date = d.dia
               and fin_private.norm(ee.motivo) not like 'retiro del dueno%'
               and fin_private.norm(ee.motivo) not like 'compensacion de pago fiado%'), 0) as egresos_operativos,
    coalesce((select sum(monto) from ee where ee.business_date = d.dia
               and fin_private.norm(ee.motivo) like 'retiro del dueno%'), 0) as retiros
  from dias d),
proy as (
  select d.dia,
    coalesce(x.tickets, 0)::numeric as tickets, coalesce(x.vendido, 0) as vendido,
    coalesce(x.fiado_nuevo, 0) as fiado_nuevo,
    coalesce(x.cobrado_efectivo + x.cobrado_transferencia + x.cobrado_tarjeta + x.cobrado_otro, 0) as cobrado_ventas,
    coalesce(x.cobros_fiado, 0) as cobros_fiado, coalesce(x.egresos_operativos, 0) as egresos_operativos,
    coalesce(x.retiros, 0) as retiros
  from dias d left join fin_private.diario x on x.comercio_id = p_comercio and x.dia = d.dia)
select r.dia, k.campo, k.p, k.r
  from ref r join proy p on p.dia = r.dia
  cross join lateral (values
    ('tickets', p.tickets, r.tickets), ('vendido', p.vendido, r.vendido), ('fiado_nuevo', p.fiado_nuevo, r.fiado_nuevo),
    ('cobrado_ventas', p.cobrado_ventas, r.cobrado_ventas), ('cobros_fiado', p.cobros_fiado, r.cobros_fiado),
    ('egresos_operativos', p.egresos_operativos, r.egresos_operativos), ('retiros', p.retiros, r.retiros)
  ) k(campo, p, r)
 where k.p is distinct from k.r
$$;

-- -------------------------------------------------------------------- fiado a un corte
-- Las aplicaciones no tienen fecha efectiva propia: se fechan con su crédito (pago o ajuste).
create or replace function fin_private.fiado_al(p_comercio uuid, p_corte date) returns jsonb
language sql stable security definer set search_path = '' as $$
with c as (
  select c.id, c.cliente_id, c.monto, c.vence_fecha
    from public.fiado_cargos c
   where c.comercio_id = p_comercio
     and coalesce(c.business_date, private.business_date(p_comercio, c.fecha_origen_device)) <= p_corte),
a as (
  select a.cargo_id, a.monto, coalesce(pf.business_date, af.business_date) as fecha
    from public.fiado_aplicaciones a
    left join public.pagos_fiado pf on a.credito_tipo = 'pago' and pf.comercio_id = a.comercio_id and pf.id = a.credito_id
    left join public.ajustes_fiado af on a.credito_tipo = 'ajuste' and af.comercio_id = a.comercio_id and af.id = a.credito_id
   where a.comercio_id = p_comercio),
s as (
  select c.cliente_id, c.vence_fecha,
         c.monto - coalesce((select sum(a.monto) from a where a.cargo_id = c.id and a.fecha <= p_corte), 0) as pend
    from c)
select jsonb_build_object(
  'corte', p_corte,
  'pendiente', coalesce(sum(s.pend) filter (where s.pend > 0.004), 0),
  'vencido', coalesce(sum(s.pend) filter (where s.pend > 0.004 and s.vence_fecha < p_corte), 0),
  'clientes', count(distinct s.cliente_id) filter (where s.pend > 0.004),
  'aplicaciones_sin_fecha', (select count(*) from a where a.fecha is null))
from s
$$;

-- --------------------------------------------------------------------- acceso
create or replace function fin_private.exigir_duenio(p_comercio uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'FIN_SIN_SESION' using errcode = '42501'; end if;
  if not exists (select 1 from public.comercio_miembros m
                  where m.comercio_id = p_comercio and m.user_id = auth.uid() and m.rol = 'duenio'
                    and m.activo and m.revoked_at is null) then
    raise exception 'FIN_ACCESO_DENEGADO' using errcode = '42501';
  end if;
end $$;

create or replace function public.fin_resumen_v1(p_comercio uuid, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_hoy date; v_estado fin_private.estado; v_tot jsonb; v_dias jsonb; v_egr jsonb; v_fiado jsonb;
  v_cobrado numeric; v_ultimo_cierre timestamptz; v_cierres integer; v_pend integer; v_tardias integer;
begin
  perform fin_private.exigir_duenio(p_comercio);
  if p_desde is null or p_hasta is null or p_hasta < p_desde or p_hasta - p_desde > 92 then
    raise exception 'FIN_PERIODO_INVALIDO' using errcode = '22023';
  end if;
  v_hoy := private.business_date(p_comercio, now());
  select * into v_estado from fin_private.estado where comercio_id = p_comercio;

  select jsonb_build_object(
      'tickets', coalesce(sum(tickets), 0), 'vendido', coalesce(sum(vendido), 0),
      'anuladas', coalesce(sum(anuladas), 0), 'anulado', coalesce(sum(anulado), 0),
      'fiado_nuevo', coalesce(sum(fiado_nuevo), 0),
      'cobrado_ventas', jsonb_build_object('efectivo', coalesce(sum(cobrado_efectivo), 0),
         'transferencia', coalesce(sum(cobrado_transferencia), 0), 'tarjeta', coalesce(sum(cobrado_tarjeta), 0),
         'otro', coalesce(sum(cobrado_otro), 0)),
      'cobros_fiado', coalesce(sum(cobros_fiado), 0), 'compensaciones_fiado', coalesce(sum(compensaciones_fiado), 0),
      'egresos_operativos', coalesce(sum(egresos_operativos), 0),
      'egresos_sin_clasificar', coalesce(sum(egresos_sin_clasificar), 0), 'retiros', coalesce(sum(retiros), 0),
      'verificado_mp', coalesce(sum(verificado_mp), 0), 'transferencias_manuales', coalesce(sum(transferencias_manuales), 0),
      'mp_a_revisar', coalesce(sum(mp_a_revisar), 0)),
    coalesce(sum(cobrado_efectivo + cobrado_transferencia + cobrado_tarjeta + cobrado_otro + cobros_fiado
                 - compensaciones_fiado), 0),
    coalesce(sum(ventas_tardias), 0)::integer,
    coalesce(jsonb_agg(jsonb_build_object('dia', dia, 'tickets', tickets, 'vendido', vendido,
      'cobrado', cobrado_efectivo + cobrado_transferencia + cobrado_tarjeta + cobrado_otro + cobros_fiado - compensaciones_fiado,
      'fiado_nuevo', fiado_nuevo, 'egresos_operativos', egresos_operativos, 'retiros', retiros,
      'ventas_tardias', ventas_tardias, 'mp_a_revisar', mp_a_revisar) order by dia), '[]'::jsonb)
    into v_tot, v_cobrado, v_tardias, v_dias
    from fin_private.diario where comercio_id = p_comercio and dia between p_desde and p_hasta;

  select coalesce(jsonb_object_agg(k, s), '{}'::jsonb) into v_egr from (
    select coalesce(c.categoria, 'sin_clasificar') || '/' || coalesce(nullif(c.forma, ''), 'sin_medio') as k, sum(c.monto) as s
      from fin_private.contribuciones c
     where c.comercio_id = p_comercio and c.dia between p_desde and p_hasta
       and c.metrica in ('egreso_operativo', 'retiro')
     group by 1) e;

  select max(k.closed_at_server),
         count(*) filter (where private.business_date(p_comercio, k.closed_at_server) between p_desde and p_hasta)::integer
    into v_ultimo_cierre, v_cierres
    from public.cierres_caja k where k.comercio_id = p_comercio;
  select count(*)::integer into v_pend from fin_private.dias_pendientes where comercio_id = p_comercio;
  v_fiado := fin_private.fiado_al(p_comercio, least(p_hasta, v_hoy));

  return jsonb_build_object(
    'version', fin_private.version(), 'desde', p_desde, 'hasta', p_hasta,
    'totales', v_tot || jsonb_build_object('cobrado', v_cobrado,
       'flujo_operativo', v_cobrado - (v_tot->>'egresos_operativos')::numeric),
    'egresos_por_categoria_medio', v_egr,
    'dias', v_dias,
    'fiado', v_fiado,
    'calidad', jsonb_build_object(
      'procesado', v_estado.comercio_id is not null,
      'corte_at', v_estado.corte_at, 'historia_desde', v_estado.historia_desde,
      'historico_insuficiente', v_estado.historia_desde is null or p_desde < v_estado.historia_desde,
      'periodo_en_curso', p_hasta >= v_hoy,
      'dias_pendientes', v_pend, 'ventas_tardias', v_tardias,
      'ultimo_cierre_servidor', v_ultimo_cierre, 'cierres_en_periodo', v_cierres,
      'margen', 'no_disponible'));
end $$;

create or replace function public.fin_detalle_v1(p_comercio uuid, p_dia date, p_metrica text default null,
  p_limite integer default 50, p_despues text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_items jsonb; v_ultimo text; v_n integer;
begin
  perform fin_private.exigir_duenio(p_comercio);
  if p_dia is null or p_limite is null or p_limite < 1 or p_limite > 200 then
    raise exception 'FIN_PARAMETRO_INVALIDO' using errcode = '22023';
  end if;
  with filas as (
    select c.fuente || '/' || c.id_origen || '/' || c.componente as clave, c.*
      from fin_private.contribuciones c
     where c.comercio_id = p_comercio and c.dia = p_dia
       and (p_metrica is null or c.metrica = p_metrica)
       and (p_despues is null or c.fuente || '/' || c.id_origen || '/' || c.componente > p_despues)
     order by clave limit p_limite)
  select coalesce(jsonb_agg(jsonb_build_object('clave', clave, 'fuente', fuente, 'id_origen', id_origen,
           'componente', componente, 'metrica', metrica, 'monto', monto, 'forma', forma, 'categoria', categoria,
           'estado_conc', estado_conc, 'fecha_efectiva', fecha_efectiva, 'recibido_at', recibido_at) order by clave),
           '[]'::jsonb), max(clave), count(*)::integer
    into v_items, v_ultimo, v_n from filas;
  return jsonb_build_object('items', v_items, 'siguiente', case when v_n = p_limite then v_ultimo end);
end $$;

-- --------------------------------------------------------------------- permisos
revoke all on all tables in schema fin_private from public, anon, authenticated;
revoke all on all functions in schema fin_private from public, anon, authenticated;
revoke all on function public.fin_resumen_v1(uuid, date, date) from public, anon;
revoke all on function public.fin_detalle_v1(uuid, date, text, integer, text) from public, anon;
grant execute on function public.fin_resumen_v1(uuid, date, date) to authenticated;
grant execute on function public.fin_detalle_v1(uuid, date, text, integer, text) to authenticated;

commit;
