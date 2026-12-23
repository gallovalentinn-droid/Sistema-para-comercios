-- Historial informativo. No modifica turnos ni crea arqueos.
create function public.historial_sin_arqueo_v1(
  p_comercio uuid, p_antes timestamptz default null, p_segmento uuid default null
) returns table (
  segmento uuid, apertura timestamptz, vigente_posible boolean,
  ventas bigint, anuladas bigint, vendido numeric, ultima_venta timestamptz,
  egresos numeric, cobros_brutos numeric
)
language sql stable security invoker set search_path = ''
as $$
  with turnos as materialized (
    select t.segment_id, t.opened_at_device,
      not exists (select 1 from public.caja_sesion_segmentos z
        where z.comercio_id=p_comercio and z.root_session_id=t.root_session_id
          and z.opened_at_device>t.opened_at_device) as posible
    from public.caja_sesion_segmentos t
    where t.comercio_id=p_comercio
      and exists (select 1 from public.comercio_miembros m
        where m.comercio_id=p_comercio and m.user_id=(select auth.uid())
          and m.activo and m.revoked_at is null and m.rol in ('duenio','admin'))
      and t.closed_at_device is null and t.interrumpido_at_device is null
      and not exists (select 1 from public.cierres_caja c
        where c.comercio_id=p_comercio and c.session_segment_id=t.segment_id)
      and (p_antes is null or (t.opened_at_device,t.segment_id)<(p_antes,p_segmento))
    order by t.opened_at_device desc,t.segment_id desc limit 200
  ), v as (
    select x.session_segment_id k, count(*) filter(where a.id is null) n,
      count(a.id) bajas, sum(x.total) filter(where a.id is null) importe,
      max(x.occurred_at_device) ultima
    from public.ventas x join turnos t on t.segment_id=x.session_segment_id
    left join public.venta_anulaciones a on a.comercio_id=p_comercio and a.venta_id=x.id
    where x.comercio_id=p_comercio group by 1
  ), e as (
    select x.session_segment_id k,sum(x.monto) importe
    from public.egresos x join turnos t on t.segment_id=x.session_segment_id
    where x.comercio_id=p_comercio and not exists (
      select 1 from public.egreso_reversiones r where r.comercio_id=p_comercio and r.egreso_id=x.id)
    group by 1
  ), p as (
    select x.session_segment_id k,sum(x.monto) importe
    from public.pagos_fiado x join turnos t on t.segment_id=x.session_segment_id
    where x.comercio_id=p_comercio group by 1
  )
  select t.segment_id,t.opened_at_device,t.posible,coalesce(v.n,0),coalesce(v.bajas,0),
    coalesce(v.importe,0)::numeric,v.ultima,coalesce(e.importe,0)::numeric,coalesce(p.importe,0)::numeric
  from turnos t left join v on v.k=t.segment_id left join e on e.k=t.segment_id left join p on p.k=t.segment_id
  order by t.opened_at_device desc,t.segment_id desc
$$;
revoke all on function public.historial_sin_arqueo_v1(uuid,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.historial_sin_arqueo_v1(uuid,timestamptz,uuid) to authenticated;
