-- Eliminación de cuenta (P0-7, SEG-03): al borrar a una persona se borran sus datos (CASCADE), pero los pagos
-- quedan anonimizados (sin user_id) porque pueden tener que conservarse por obligaciones tributarias.
-- No borra ni cambia filas existentes: solo la regla de la clave foránea.
alter table app.payment alter column user_id drop not null;
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'app.payment'::regclass and contype = 'f' and conkey = array[
     (select attnum from pg_attribute where attrelid = 'app.payment'::regclass and attname = 'user_id')
   ]::smallint[];
  if c is not null then execute format('alter table app.payment drop constraint %I', c); end if;
end $$;
alter table app.payment add constraint payment_user_id_fkey
  foreign key (user_id) references "user" ("id") on delete set null;
