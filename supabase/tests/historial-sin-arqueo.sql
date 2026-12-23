begin;
create schema hist_test;
create table hist_test.comercio_miembros(comercio_id uuid,user_id uuid,activo boolean,revoked_at timestamptz,rol text);
create table hist_test.caja_sesion_segmentos(comercio_id uuid,segment_id uuid,root_session_id uuid,opened_at_device timestamptz,closed_at_device timestamptz,interrumpido_at_device timestamptz);
create table hist_test.cierres_caja(comercio_id uuid,session_segment_id uuid);
create table hist_test.ventas(comercio_id uuid,session_segment_id uuid,id uuid,total numeric,occurred_at_device timestamptz);
create table hist_test.venta_anulaciones(comercio_id uuid,venta_id uuid,id uuid);
create table hist_test.egresos(comercio_id uuid,session_segment_id uuid,id uuid,monto numeric);
create table hist_test.egreso_reversiones(comercio_id uuid,egreso_id uuid);
create table hist_test.pagos_fiado(comercio_id uuid,session_segment_id uuid,monto numeric);
grant usage on schema hist_test to authenticated;
grant select on all tables in schema hist_test to authenticated;
-- RPC
set local request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
insert into hist_test.comercio_miembros values(md5('c')::uuid,auth.uid(),true,null,'duenio');
insert into hist_test.caja_sesion_segmentos select md5('c')::uuid,md5(i::text)::uuid,md5('r')::uuid,now()-i*interval '1 hour',null,null from generate_series(1,203) i;
insert into hist_test.cierres_caja values(md5('c')::uuid,md5('203')::uuid);
update hist_test.caja_sesion_segmentos set interrumpido_at_device=now() where segment_id=md5('202')::uuid;
insert into hist_test.ventas select md5('c')::uuid,md5('1')::uuid,md5(i::text)::uuid,15.50,now() from generate_series(1,2) i;
insert into hist_test.venta_anulaciones values(md5('c')::uuid,md5('1')::uuid,gen_random_uuid());
insert into hist_test.egresos values(md5('c')::uuid,md5('1')::uuid,md5('3')::uuid,20);
insert into hist_test.egreso_reversiones values(md5('c')::uuid,md5('3')::uuid);
insert into hist_test.pagos_fiado values(md5('c')::uuid,md5('1')::uuid,31);
set local role authenticated;
do $test$
declare x record;
begin
select * into strict x from hist_test.historial_sin_arqueo_v1(md5('c')::uuid) where segmento=md5('1')::uuid;
assert x.ventas=1 and x.anuladas=1 and x.vendido=15.50 and x.egresos=0 and x.cobros_brutos=31 and x.vigente_posible;
assert (select count(*) from hist_test.historial_sin_arqueo_v1(md5('c')::uuid))=200;
assert (select count(*) from hist_test.historial_sin_arqueo_v1(md5('c')::uuid,now()-interval '200 hours',md5('200')::uuid))=1;
assert not exists(select from hist_test.historial_sin_arqueo_v1(gen_random_uuid()));
end $test$;
reset role;
update hist_test.comercio_miembros set rol='empleado';
set local role authenticated;
do $test$ begin
assert not exists(select from hist_test.historial_sin_arqueo_v1(md5('c')::uuid));
end $test$;
rollback;
