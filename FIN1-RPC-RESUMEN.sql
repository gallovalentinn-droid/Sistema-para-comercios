-- FIN1-RPC: RPC públicas del Resumen financiero (etapa 2). NO forman parte del paquete de comparación.
-- Requiere FIN1-RESUMEN-PROYECCION.sql. CANDIDATO LOCAL: no se instala en producción sin una decisión de etapa 2.
begin;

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
revoke all on all functions in schema fin_private from public, anon, authenticated;
revoke all on function public.fin_resumen_v1(uuid, date, date) from public, anon;
revoke all on function public.fin_detalle_v1(uuid, date, text, integer, text) from public, anon;
grant execute on function public.fin_resumen_v1(uuid, date, date) to authenticated;
grant execute on function public.fin_detalle_v1(uuid, date, text, integer, text) to authenticated;

commit;
