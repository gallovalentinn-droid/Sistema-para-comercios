-- Vista del comercio para quien puede consultar Resumen. Nunca modifica la caja.
create function public.vista_comercio_v1(
  p_comercio uuid, p_desde date, p_hasta date,
  p_antes timestamptz default null, p_id uuid default null
) returns jsonb language plpgsql stable security invoker set search_path=''
as $$
declare
  zona text;
  inicio timestamptz;
  fin timestamptz;
  resultado jsonb;
begin
  if not exists (
    select from public.comercio_miembros m where m.comercio_id=p_comercio
      and m.user_id=(select auth.uid()) and m.activo and m.revoked_at is null
      and (m.rol in ('duenio','admin') or m.permisos->>'resumen_ver'='true')
  ) then raise insufficient_privilege using message='RESUMEN_NO_AUTORIZADO'; end if;
  if p_desde is null or p_hasta is null or p_desde>p_hasta or
    (p_antes is null)<>(p_id is null) then raise exception 'RANGO_INVALIDO'; end if;
  select coalesce(nullif(c.timezone,''),'America/Argentina/Buenos_Aires') into strict zona
    from public.comercios c where c.id=p_comercio and c.deleted_at is null;
  inicio:=p_desde::timestamp at time zone zona;
  fin:=(p_hasta+1)::timestamp at time zone zona;
  with ventas as materialized (
    select v.id,v.ticket_ref,v.ticket_seq,v.occurred_at_device fecha,v.total,v.forma,
      exists(select from public.venta_anulaciones a where a.comercio_id=p_comercio and a.venta_id=v.id) anulada
    from public.ventas v where v.comercio_id=p_comercio
      and v.occurred_at_device>=inicio and v.occurred_at_device<fin
  ), pagina as (
    select * from ventas where p_antes is null or (fecha,id)<(p_antes,p_id)
    order by fecha desc,id desc limit 51
  )
  select jsonb_build_object(
    'actualizado',statement_timestamp(),'zona',zona,
    'ventas',count(*) filter(where not anulada),'anuladas',count(*) filter(where anulada),
    'vendido',coalesce(sum(total) filter(where not anulada),0),
    'cierres',(select count(*) from public.cierres_caja c where c.comercio_id=p_comercio
      and c.closed_at_device>=inicio and c.closed_at_device<fin),
    'cobros',(select coalesce(sum(p.monto),0) from public.pagos_fiado p where p.comercio_id=p_comercio
      and p.occurred_at_device>=inicio and p.occurred_at_device<fin),
    'egresos',(select coalesce(sum(e.monto),0) from public.egresos e where e.comercio_id=p_comercio
      and e.occurred_at_device>=inicio and e.occurred_at_device<fin
      and not exists(select from public.egreso_reversiones r where r.comercio_id=p_comercio and r.egreso_id=e.id)),
    'filas',coalesce((select jsonb_agg(to_jsonb(q) order by q.fecha desc,q.id desc) from pagina q),'[]'::jsonb)
  ) into resultado from ventas;
  return resultado;
end $$;
revoke all on function public.vista_comercio_v1(uuid,date,date,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.vista_comercio_v1(uuid,date,date,timestamptz,uuid) to authenticated;
