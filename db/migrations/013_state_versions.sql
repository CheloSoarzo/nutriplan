-- Fase B: control de concurrencia del estado de la app (antes ganaba la última escritura y un teléfono podía
-- borrar en silencio lo que guardó otro). Cada clave (perfil, entrenamientos, medidas…) lleva su versión; quien
-- guarda dice desde qué versión cambió y, si otro dispositivo guardó antes, recibe un conflicto para resolverlo.
alter table app.user_state add column if not exists versions jsonb not null default '{}'::jsonb;
