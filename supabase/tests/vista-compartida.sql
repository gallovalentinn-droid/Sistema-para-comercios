-- En Docker, insertar la migración en el marcador RPC con public. cambiado a qa128.
begin;
create schema qa128;
create table qa128.comercios(id uuid,timezone text,deleted_at timestamptz);
create table qa128.comercio_miembros(comercio_id uuid,user_id uuid,rol text,activo boolean,revoked_at timestamptz,permisos jsonb);
create table qa128.ventas(comercio_id uuid,id uuid,ticket_ref text,ticket_seq int,occurred_at_device timestamptz,total numeric,forma text);
create table qa128.venta_anulaciones(comercio_id uuid,venta_id uuid);
create table qa128.egresos(comercio_id uuid,id uuid,occurred_at_device timestamptz,monto numeric);
create table qa128.egreso_reversiones(comercio_id uuid,egreso_id uuid);
create table qa128.pagos_fiado(comercio_id uuid,occurred_at_device timestamptz,monto numeric);
create table qa128.cierres_caja(comercio_id uuid,closed_at_device timestamptz);
grant usage on schema qa128 to authenticated;
grant select on all tables in schema qa128 to authenticated;
-- RPC
insert into qa128.comercios values(md5('c')::uuid,'America/Argentina/Buenos_Aires',null);
insert into qa128.comercio_miembros values
 (md5('c')::uuid,md5('d')::uuid,'duenio',true,null,'{}'),
 (md5('c')::uuid,md5('e')::uuid,'empleado',true,null,'{"resumen_ver":true}'),
 (md5('c')::uuid,md5('x')::uuid,'empleado',true,null,'{"caja_operar":true}'),
 (md5('c')::uuid,md5('r')::uuid,'admin',true,now(),'{}');
insert into qa128.ventas select md5('c')::uuid,md5(i::text)::uuid,'t',i,'2026-12-24 02:59:59.999999Z',10.15,'efectivo' from generate_series(1,51) i;
insert into qa128.ventas values(md5('c')::uuid,gen_random_uuid(),'t',52,'2026-12-24 03:00Z',42,'efectivo'),(md5('b')::uuid,gen_random_uuid(),'t',53,'2026-12-23 15:00Z',5,'efectivo');
insert into qa128.venta_anulaciones values(md5('c')::uuid,md5('1')::uuid);
insert into qa128.egresos values(md5('c')::uuid,md5('1')::uuid,'2026-12-23 03:00Z',11),(md5('c')::uuid,md5('2')::uuid,'2026-12-23 03:00Z',12);
insert into qa128.egreso_reversiones values(md5('c')::uuid,md5('1')::uuid);
insert into qa128.pagos_fiado values(md5('c')::uuid,'2026-12-23 03:00Z',25);
insert into qa128.cierres_caja values(md5('c')::uuid,'2026-12-23 03:00Z');
set local role authenticated;
do $$
declare c uuid:=md5('c')::uuid; dia date:='2026-12-23'; r jsonb; fila jsonb; u text;
begin
  foreach u in array array['d','e'] loop
    perform set_config('request.jwt.claim.sub',md5(u)::uuid::text,true);
    r:=qa128.vista_comercio_v1(c,dia,dia);
    assert r @> '{"ventas":50,"anuladas":1,"vendido":507.50,"cierres":1,"egresos":12,"cobros":25}'::jsonb;
    assert jsonb_array_length(r->'filas')=51;
    fila:=r->'filas'->49;
    assert jsonb_array_length(qa128.vista_comercio_v1(c,dia,dia,(fila->>'fecha')::timestamptz,(fila->>'id')::uuid)->'filas')=1;
    begin perform qa128.vista_comercio_v1(md5('b')::uuid,dia,dia);raise exception 'aislamiento';exception when insufficient_privilege then null;end;
  end loop;
  foreach u in array array['x','r'] loop
    perform set_config('request.jwt.claim.sub',md5(u)::uuid::text,true);
    begin perform qa128.vista_comercio_v1(c,dia,dia);raise exception 'permisos';exception when insufficient_privilege then null;end;
  end loop;
end $$;
rollback;
