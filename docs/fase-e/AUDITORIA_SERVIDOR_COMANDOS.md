# eat4fun — Auditoría de solo lectura del servidor actual: comandos exactos (fase E2)

**Estado: NO EJECUTADO. Espera autorización del propietario.** Ningún comando escribe, reinicia, instala ni cambia
permisos. Ninguno imprime contraseñas, claves ni tokens: de las variables secretas solo se informa si existen (y, en
Mercado Pago, si la credencial es de prueba o de producción por su prefijo). No se leen datos de personas: de la base solo
salen conteos, roles, permisos y estructura.

**Cómo se ejecuta:** desde el Mac del propietario (único lugar con la llave), con una sesión de Remote Control abierta en
ese Mac. Cada bloque es un `ssh eat4fun '…'`; la salida se guarda en `~/Documents/nutripal/auditoria-servidor-<fecha>.txt`
y se revisa antes de compartirla.

## A. Sistema, recursos y ubicación

```bash
ssh eat4fun 'hostnamectl --static; lsb_release -ds; uname -r; timedatectl show -p Timezone --value; uptime -p'
ssh eat4fun 'nproc; free -h; df -h / /var/lib/docker 2>/dev/null; lsblk -o NAME,SIZE,TYPE,MOUNTPOINT'
ssh eat4fun 'curl -fsS http://169.254.169.254/v1/region/regioncode; echo'   # metadatos internos de Vultr (sin servicios externos)
```

## B. Red, firewall, puertos y servicios

```bash
ssh eat4fun 'sudo -n ufw status verbose'
ssh eat4fun 'sudo -n ss -tulpn | grep LISTEN'
ssh eat4fun 'systemctl is-active docker fail2ban unattended-upgrades ssh; sudo -n fail2ban-client status sshd | head -5'
ssh eat4fun 'sudo -n sshd -T | grep -Ei "^(permitrootlogin|passwordauthentication|pubkeyauthentication|kbdinteractiveauthentication) "'
ssh eat4fun 'ls /var/run/reboot-required 2>/dev/null; apt list --upgradable 2>/dev/null | wc -l'
```

## C. Docker y aplicación

```bash
ssh eat4fun 'docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"'
ssh eat4fun 'ls -la /opt/eat4fun; docker compose -f /opt/eat4fun/docker-compose.yml config --services 2>/dev/null'
ssh eat4fun 'docker inspect --format "{{.Name}} {{.Config.Image}} restart={{.HostConfig.RestartPolicy.Name}}" $(docker ps -q)'
ssh eat4fun 'curl -fsS -o /dev/null -w "%{http_code} %{time_total}s\n" http://127.0.0.1:3000/'
```

## D. Variables de entorno (sin valores secretos)

```bash
# Solo NOMBRES de todas las variables:
ssh eat4fun 'sudo -n cut -d= -f1 /opt/eat4fun/app.env | sort'
# Valores NO secretos:
ssh eat4fun 'sudo -n grep -E "^(NODE_ENV|AI_DATA_MODE|AI_VERIFIED_PROVIDERS|AI_PROVIDER|MAIL_MODE|BETTER_AUTH_URL|PLAN_PRICE_CLP|PLAN_DAYS|E4F_DEMO_FEATURES|MP_SANDBOX)=" /opt/eat4fun/app.env'
# Secretos: solo si existen y su largo; Mercado Pago, solo el prefijo (TEST- = prueba, APP_USR- = producción):
ssh eat4fun 'sudo -n awk -F= "/^(GEMINI_API_KEY|BREVO_API_KEY|GOOGLE_CLIENT_SECRET|BETTER_AUTH_SECRET|MP_WEBHOOK_SECRET|DATABASE_URL)=/{print \$1\": definida, largo \"length(\$2)}" /opt/eat4fun/app.env'
ssh eat4fun 'sudo -n awk -F= "/^MP_ACCESS_TOKEN=/{split(\$2,a,\"-\"); print \"MP_ACCESS_TOKEN prefijo: \"a[1]}" /opt/eat4fun/app.env'
# Listas de correos: solo cuántas y si hay dominios de correo público (que desde E1 se ignoran):
ssh eat4fun 'sudo -n awk -F= "/^(ADMIN_EMAILS|ALLOWED_EMAILS)=/{n=split(\$2,a,\",\"); p=0; for(i in a) if (a[i] ~ /^@(gmail|hotmail|outlook|yahoo|icloud)\\./) p++; print \$1\": \"n\" entradas, \"p\" dominios públicos\"}" /opt/eat4fun/app.env'
# Usuario de conexión de la app (sin contraseña):
ssh eat4fun 'sudo -n sed -nE "s#^DATABASE_URL=postgres(ql)?://([^:]+):.*@([^/]+)/(.*)#usuario=\2 host=\3 base=\4#p" /opt/eat4fun/app.env'
```

## E. PostgreSQL (solo lectura; el contenedor se identifica en C, aquí `<pg>`)

```bash
ssh eat4fun 'docker exec <pg> psql -U eat4fun -d eat4fun -Atc "select version()"'
ssh eat4fun 'docker exec <pg> psql -U eat4fun -d eat4fun -Atc "select rolname, rolsuper, rolbypassrls, rolcanlogin, rolcreaterole from pg_roles where rolname !~ \x27^pg_\x27 order by 1"'
ssh eat4fun 'docker exec <pg> psql -U eat4fun -d eat4fun -Atc "select name from schema_migrations order by 1"'
ssh eat4fun 'docker exec <pg> psql -U eat4fun -d eat4fun -Atc "select n.nspname||\x27.\x27||c.relname, pg_get_userbyid(c.relowner), c.relrowsecurity, c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind=\x27r\x27 and n.nspname in (\x27public\x27,\x27app\x27) order by 1"'
ssh eat4fun 'docker exec <pg> psql -U eat4fun -d eat4fun -Atc "select grantee, table_schema||\x27.\x27||table_name, string_agg(privilege_type, \x27,\x27 order by privilege_type) from information_schema.role_table_grants where table_schema in (\x27public\x27,\x27app\x27) and grantee like \x27eat4fun%\x27 group by 1,2 order by 1,2"'
ssh eat4fun 'docker exec <pg> psql -U eat4fun -d eat4fun -Atc "select pg_has_role(\x27eat4fun_web\x27,\x27eat4fun_app\x27,\x27member\x27)" 2>&1'
ssh eat4fun 'docker exec <pg> psql -U eat4fun -d eat4fun -Atc "select schemaname||\x27.\x27||tablename, policyname, array_to_string(roles,\x27,\x27) from pg_policies order by 1,2"'
ssh eat4fun 'docker exec <pg> psql -U eat4fun -d eat4fun -Atc "select p.proname, p.prosecdef, array_to_string(p.proconfig,\x27,\x27) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname=\x27app\x27"'
# Solo conteos (ningún dato de persona):
ssh eat4fun 'docker exec <pg> psql -U eat4fun -d eat4fun -Atc "select (select count(*) from \"user\"), (select count(*) from session where \"expiresAt\" < now()), (select count(*) from verification where \"expiresAt\" < now()), (select count(*) from account where \"accessToken\" is not null or \"refreshToken\" is not null), pg_size_pretty(pg_database_size(current_database()))"'
```

## F. Respaldos

```bash
ssh eat4fun 'crontab -l 2>/dev/null; sudo -n ls /etc/cron.d; sudo -n grep -rl eat4fun /etc/cron.d /etc/crontab 2>/dev/null'
ssh eat4fun 'sudo -n ls -la --time-style=long-iso /var/backups/eat4fun 2>/dev/null | tail -20'
ssh eat4fun 'sudo -n du -sh /var/backups/eat4fun 2>/dev/null'
```
Los respaldos de Vultr y su última fecha se miran en la consola de Vultr (lo hace el propietario).

## G. TLS y Cloudflare (desde el contenedor de trabajo, sin acceso al servidor)

```bash
curl -sI https://eat4fun.cl | grep -iE "^(server|strict-transport|content-security|cf-ray)"
echo | openssl s_client -connect eat4fun.cl:443 -servername eat4fun.cl 2>/dev/null | openssl x509 -noout -issuer -dates
# En el servidor: certificado de origen que usa el proxy (emisor y vencimiento):
ssh eat4fun 'sudo -n find /etc -name "*.pem" -path "*eat4fun*" -exec openssl x509 -noout -subject -issuer -enddate -in {} \; 2>/dev/null'
```
El modo SSL (Full strict), WAF y reglas de límite de Cloudflare se revisan en el panel (propietario).

## H. Registros (solo conteos y tipos, sin contenido)

```bash
ssh eat4fun 'docker logs --since 168h <app> 2>&1 | grep -ciE "error|exception"'
ssh eat4fun 'docker logs --since 168h <app> 2>&1 | grep -oE "\[(pagos|meals|auth|ai)[^]]*\]" | sort | uniq -c'
ssh eat4fun 'sudo -n journalctl -u ssh --since "7 days ago" | grep -c "Failed\|Invalid user"'
```

## Qué decide esta auditoría

Rol de conexión real y si 023 hace falta; si `AI_VERIFIED_PROVIDERS` está bien; si el respaldo actual funciona y
dónde está; credenciales de Mercado Pago (prueba o producción); tokens OAuth antiguos (cuántos); estado de TLS,
firewall y puertos. Con eso se cierra la sección «No verificado» de la matriz y se planifica el despliegue de 0.7.0+.
