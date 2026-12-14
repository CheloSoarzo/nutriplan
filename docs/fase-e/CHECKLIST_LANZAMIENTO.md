# eat4fun — Checklist de lanzamiento (1.0.0-rc.1)

Fecha: 13/12/2026. Infraestructura: **Vultr São Paulo, servidor actual** (decisión del propietario). Leyenda: ✓ hecho
con evidencia · ✱ parcial · ○ pendiente · 🔒 requiere autorización del propietario. **B** = bloquea la beta cerrada ·
**L** = bloquea el lanzamiento comercial.

## 1. Código y pruebas

| Ítem | Estado | Bloquea |
|---|---|---|
| Pruebas unitarias y de base de datos en PG16 y PG17 | ✓ (ver informe de fase E) | — |
| E2E en Chromium en PG16 y PG17, como `eat4fun_web` | ✓ | — |
| GitHub CI en verde | ✓ (ver informe) | — |
| Firefox y WebKit (emulados) en CI | ✱ trabajo informativo; los resultados están en el informe | L |
| Dispositivos reales (guía manual) | ○ | L (prioridad alta), no B |
| Prueba de carga aislada; bloqueo del pool corregido | ✓ | — |
| Latencia medida desde Chile (`tests/latencia/latencia-chile.sh`) | ○ la ejecuta el propietario | L |
| Migraciones 007–025 ensayadas sobre una copia sintética; 0.6.0 compatible con la base nueva | ✓ | — |

## 2. Seguridad

| Ítem | Estado | Bloquea |
|---|---|---|
| Matriz de riesgos sin hallazgos críticos abiertos en el código | ✓ | — |
| Registro de auditoría de administración (024) | ✓ | — |
| Administración solo por correos completos | ✓ | — |
| `MP_SANDBOX` nunca con credenciales reales | ✓ | — |
| Acciones del informe privado de la auditoría del servidor (fuera del repositorio) | ○ 🔒 | **B** |
| Tokens OAuth antiguos (SQL de la fase A, no ejecutado) | ○ 🔒 | L |
| Repetir la parte SQL de la auditoría en una transacción de solo lectura con tiempo máximo | ○ 🔒 opcional | — |

## 3. Datos, respaldos y despliegue

| Ítem | Estado | Bloquea |
|---|---|---|
| Plan de despliegue y recuperación en São Paulo | ✓ documento | — |
| Desplegar 1.0.0-rc.1 (respaldo previo, mantenimiento, huellas) | ○ 🔒 | **B** |
| Rol de respaldo sin contraseña + script nuevo + ubicar el programador actual | ○ 🔒 | **B** |
| Claves age (privada fuera del servidor) | ○ 🔒 el propietario las genera | **B** |
| R2 con bloqueo de 14 días, jurisdicción UE (USD 0 esperado) | ○ 🔒 + revisión legal | L (B si no se acepta el riesgo) |
| WAL-G (RPO ≤ 5 min) | ○ 🔒 | L |
| Restauración completa probada con un respaldo real | ○ 🔒 | **B** |
| Retención de 14 días aprobada | ○ 🔒 | L |
| Retención programada (`npm run db:retencion`) | ○ 🔒 | L |

## 4. Operación

| Ítem | Estado | Bloquea |
|---|---|---|
| `/api/health` | ✓ | — |
| Alertas de caída y de respaldo | ○ 🔒 | **B** |
| Staging efímero en CI | ✓ | — |
| Staging local con Mercado Pago sandbox | ○ | L |

## 5. Producto, legal y nutrición

| Ítem | Estado | Bloquea |
|---|---|---|
| Privacidad informa la ubicación (São Paulo, Brasil) | ✓ en la rama (se publica al desplegar) | **B** |
| Revisión legal (Ley 19.628/21.719, transferencia internacional, consumidor) | ○ paquete listo | L (B: o revisión, o aceptación del propietario) |
| Revisión nutricional | ○ paquete listo | L |
| Gemini real validado con el protocolo | ○ 🔒 (USD 2 propuestos) | L (B: o validado, o IA en la nube apagada) |
| Pagos en sandbox real | ○ 🔒 | L |
| Boletas (SII) y contador | ○ | L |
| `salesEnabled=true` | ○ 🔒 **solo al final** | L |

## 6. Beta cerrada

| Ítem | Estado |
|---|---|
| Plan de beta (10–20 adultos, 4 semanas, sin cobro) | ✓ documento |
| Inicio | ○ 🔒 **no iniciada**; requiere todos los **B** |
