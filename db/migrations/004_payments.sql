-- Pagos en línea (Mercado Pago, API de Orders). Solo el servidor los lee y escribe; sin datos de tarjeta.
create table if not exists app.payment (
  id bigserial primary key,
  user_id text not null references "user" ("id") on delete cascade,
  provider text not null default 'mercadopago',
  external_reference text not null unique,
  provider_order_id text unique,
  amount_clp int not null check (amount_clp > 0),
  days int not null check (days > 0),
  status text not null default 'created' check (status in ('created', 'paid', 'failed', 'refunded')),
  provider_status text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists payment_user_idx on app.payment (user_id);
revoke all on app.payment from eat4fun_app;
