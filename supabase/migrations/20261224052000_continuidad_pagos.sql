-- La consulta no abre, cierra ni cambia de turno ninguna operación.
create or replace function public.continuidad_caja_v1(p_comercio uuid,p_caja uuid,p_equipo uuid,p_actual uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$
with recientes as (
  select g.segment_id id,g.opened_at_device inicio,g.apertura_contado_general fondo,
    g.apertura_contado_cigarros cigarros,r.device_id equipo,r.abierta_por titular,
    g.closed_at_device is null and g.interrumpido_at_device is null and r.closed_at_server is null
    and not exists(select from public.cierres_caja x where x.comercio_id=p_comercio
      and x.session_segment_id=g.segment_id) abierto
  from public.caja_sesion_segmentos g join public.caja_sesiones r
    on r.id=g.root_session_id and r.comercio_id=g.comercio_id
  where g.comercio_id=p_comercio and r.caja_id=p_caja and exists(
    select from public.comercio_miembros m where m.comercio_id=p_comercio and m.user_id=(select auth.uid())
    and m.activo and m.revoked_at is null and m.rol in ('duenio','admin'))
  order by g.opened_at_device desc,g.created_at desc,g.segment_id limit 2
), orden as (
  select *,row_number() over(order by inicio desc,id) n from recientes
), par as (
  select a.*,b.inicio hasta,b.fondo segundo,b.cigarros segundo_cig
  from orden a left join orden b on b.n=1 and p_actual is not null
  where a.n=case when p_actual is null then 1 else 2 end and a.abierto and a.equipo<>p_equipo
    and a.titular=(select auth.uid()) and
    ((p_actual is null and a.inicio>now()-interval '24 hours') or
     (b.id=p_actual and b.abierto and b.titular=a.titular and b.equipo=p_equipo
      and b.inicio>a.inicio and b.inicio-a.inicio<interval '24 hours'))
), filas as (
  select v.id,v.session_segment_id segmento,v.total,v.forma,v.occurred_at_device fecha,v.ticket_ref ticket,
    (select jsonb_agg(jsonb_build_object('forma',p.forma,'monto',p.monto) order by p.forma,p.monto,p.id)
       from public.venta_pagos p where p.comercio_id=p_comercio and p.venta_id=v.id) pagos,
    exists(select from public.venta_anulaciones x where x.venta_id=v.id and x.comercio_id=p_comercio)
    or exists(select from public.cierre_ventas x where x.venta_id=v.id and x.comercio_id=p_comercio) excluida
  from par a join public.ventas v on v.comercio_id=p_comercio and v.session_segment_id in (a.id,p_actual)
)
select jsonb_build_object('anterior',a.id,'desde',a.inicio,'actual',p_actual,'fondo',a.fondo,
  'ventas',(select jsonb_agg(jsonb_build_object('id',id,'segmento',segmento,'total',total,
     'forma',forma,'pagos',pagos,'fecha',fecha,'ticket',ticket) order by fecha,id) from filas),
  'compatible',coalesce(p_actual is not null and a.fondo=a.segundo and a.cigarros=0 and a.segundo_cig=0
    and exists(select from filas where segmento=p_actual)
    and not exists(select from filas where excluida or (segmento=a.id and fecha>=a.hasta)
      or pagos is null or (select sum((p->>'monto')::numeric) from jsonb_array_elements(pagos) p)<>total)
    and not exists(select from public.pagos_fiado where comercio_id=p_comercio and session_segment_id=a.id)
    and not exists(select from public.egresos where comercio_id=p_comercio and session_segment_id=a.id),false))
from par a where exists(select from filas where segmento=a.id)
$$;
revoke all on function public.continuidad_caja_v1(uuid,uuid,uuid,uuid) from public,anon;
grant execute on function public.continuidad_caja_v1(uuid,uuid,uuid,uuid) to authenticated;
