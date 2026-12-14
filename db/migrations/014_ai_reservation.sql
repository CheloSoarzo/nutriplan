-- Fase B: reservas de presupuesto de IA. Antes de llamar al modelo se reserva el costo máximo estimado bajo un
-- candado: dos solicitudes simultáneas no pueden pasar ambas el tope. Sin contenido ni id real (solo el hash).
-- Las reservas vencen solas (por si el proceso se reinicia a mitad de una llamada).
create table if not exists app.ai_reservation (
  id uuid primary key default gen_random_uuid(),
  user_hash text not null check (length(user_hash) between 4 and 64),
  usd numeric(10,6) not null check (usd >= 0 and usd < 1),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists ai_reservation_expires_idx on app.ai_reservation (expires_at);
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'eat4fun_web') then
    grant select, insert, delete on app.ai_reservation to eat4fun_web;
  end if;
end $$;
