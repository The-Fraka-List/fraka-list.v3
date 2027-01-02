# FRAKA LIST

Lista de niveles estilo "demon list" de la comunidad **Fraka Clan**, con perfiles ligados a Discord, envío de records, ranking de jugadores, ruleta, eventos y panel de moderación.

## ¿Qué es?

`FRAKA LIST` reúne los niveles completados por la comunidad, ordenados por dificultad. Cada persona puede consultar los niveles, ver su puesto en el ranking y, si tiene el rol necesario en el servidor de Discord, iniciar sesión, vincular su perfil y enviar sus records.

## Cómo funciona

La web está hecha con HTML, CSS y JavaScript puro, sin paso de compilación, y se publica en GitHub Pages. Combina dos fuentes de datos:

| Qué | Dónde vive |
|---|---|
| Niveles, records publicados, eventos y personalización | Archivos JSON de este repositorio |
| Cuentas, perfiles, vínculos, envíos pendientes e historial | Supabase (base de datos y Edge Functions) |

El rol de cada usuario se comprueba en Discord con un bot, desde el servidor. Las acciones importantes vuelven a comprobarlo en el momento.

## Página web

[Fraka List](https://the-fraka-list.github.io/fraka-list.v3/)

## Preview

![preview](assets/img/preview.png)

## Secciones

0. **Inicio**
   - Presentación de la lista, accesos rápidos y tarjetas de Owners y Helpers.

1. **List**
   - Niveles ordenados por puesto, con detalle a un lado: autor, creadores, verificador, ID, puntos, requisito mínimo, contraseña, video y records.
   - Top 1 a 150 en la vista principal; del 151 en adelante, en la vista **Legacy**.

2. **Rising**
   - Lista y ranking propios, independientes de la principal.

3. **Leaderboard**
   - Ranking de jugadores según sus puntos, con foto de perfil y etiquetas.
   - Cada jugador tiene su propia pantalla de perfil.

4. **Roulette**
   - Reto con niveles al azar sobre una rueda: hay que superar un porcentaje cada vez mayor.
   - Ajustes de rango (Top 1-150 y 151 en adelante), orden aleatorio o alfabético, duración del giro y sonido.
   - El progreso se guarda en el navegador.

5. **FRK-DM**
   - "Fraka del mes": ganadores, nominados y votos de cada mes.

6. **FRK-EVENTS**
   - Eventos de la comunidad, cada uno con su pantalla, videos e imágenes.

## Puntuación

- El Top 1 vale **500** puntos y el Top 150 vale **14,5**, con una curva exponencial entre ambos.
- Del puesto 151 en adelante, cada nivel vale **1** punto.
- Los progresos de **50 % a 99 %** otorgan el **30 %** de los puntos del nivel.

## Cuentas y roles

El inicio de sesión es con Discord. Hay que estar en el servidor y tener uno de estos roles:

| Rol | Puede |
|---|---|
| Rising | Un perfil en la lista Rising: vincularlo y enviar records a Rising |
| VIP | Perfil en List y Rising, y enviar records a ambas |
| Mod | Lo de VIP y además usar el Panel de Mods |
| Admin (además de Mod) | Descargar y restaurar backups |

- Si alguien pierde su rol, el perfil se oculta y vuelve al recuperarlo.
- **Vincular perfil:** se envía una petición y, al aprobarla un Mod, queda vinculado. Ningún Mod puede aprobar la suya. Sin revisar, caduca en 24 horas.
- **Nombres:** cada persona tiene un nombre de records único, con alias opcionales.

## Envío de records

- Se puede enviar un record de un nivel existente o proponer un nivel nuevo.
- Hasta **15 envíos activos** por persona, con valores de **15 a 4000 Hz**.
- Un envío pendiente caduca a los **30 días**.
- Mientras un Mod lo revisa, queda bloqueado 15 minutos para los demás.
- Aprobar **no publica solo**: el Mod copia los datos al JSON correspondiente y sube el cambio al repositorio.

## Panel de Mods

| Pestaña | Para qué sirve |
|---|---|
| Peticiones | Aprobar o rechazar vínculos de perfil |
| Records | Revisar envíos |
| Personas | Desvincular, renombrar y agregar alias |
| Historial | Registro de acciones |
| Orden de lista | Comparar los puestos con los de la AREDL |
| Database backup | Descargar una copia de la base (solo Admin) |
| Restaurar backup | Reemplazar la base con una copia (solo Admin) |

## Estructura del proyecto

```
index.html                # Página principal
main.js                   # Carga de datos, navegación, listas, perfiles y ranking
welcome.js                # Pantalla de inicio
assets/
  css/
    variables.css         # Colores, espacios y tipografía
    nav.css               # Barra de navegación
    components.css        # Componentes reutilizables
    mobile.css            # Adaptación a pantallas chicas
    welcome.css           # Inicio
    auth.css              # Login y menú de usuario
    profiles.css          # Vinculación, envíos y Panel de Mods
    roulette.css          # Ruleta
    events.css            # Eventos
    mod-list.css          # Generador de JSON
  js/
    auth.js               # Login con Discord y verificación de rol
    profiles.js           # Perfiles vinculados (nombres, fotos, alias)
    claim.js              # Vincular perfil
    records.js            # Enviar records y ver mis envíos
    mod-panel.js          # Panel de Mods
    list-order.js         # Pestaña "Orden de lista"
    backup.js             # Pestañas de backup y restauración
    fp-ui.js              # Ventanas y componentes compartidos
    roulette.js           # Ruleta
    roulette-audio.js     # Sonidos de la ruleta
    events.js             # FRK-EVENTS
    frk-dm.js             # Fraka del mes
    frk-plus.js           # Etiquetas y degradados de jugadores
    mod-list.js           # Generador interno de JSON
    mobile-hamburger.js   # Menú para celulares
    supabase-config.js    # URL y clave publicable de Supabase
  img/                    # Imágenes
data-lvl/                 # Niveles de la lista principal
data-rising/              # Niveles de Rising
data-events/              # Eventos
fdm-arch/                 # Archivo de "Fraka del mes"
frk_plus.json             # Etiquetas y degradado por jugador
frk_plus_etiquetas.json   # Color de cada etiqueta
_baneos.json              # Jugadores ocultos
_lvl_baneos.json          # Niveles ocultos
supabase/
  sql/                    # Esquema de la base de datos
  functions/              # Edge Functions
tools/                    # Utilidades (anuncios, nombres, restauración)
.github/workflows/        # Tareas automáticas
```

## Datos de niveles

Cada nivel es un archivo JSON dentro de `data-lvl/` o `data-rising/`. En cada carpeta, `_list.json` define **qué niveles se cargan y en qué orden**; el puesto sale de esa posición.

- `id`: ID del nivel
- `name`: nombre
- `author`: quien lo publicó
- `creators`: lista de creadores
- `verifier`: quien lo verificó
- `verification`: video de verificación
- `percentToQualify`: porcentaje mínimo para clasificar
- `password`: contraseña del nivel
- `records`: lista de records, cada uno con `user`, `link`, `percent` y `hz`

Para agregar un nivel: crear su archivo y sumar el nombre (sin `.json`) a `_list.json` en el puesto que corresponda.

## Personalización

- **Eventos:** un archivo en `data-events/` (título, fecha, organizadores, descripción, portada y `media`) y su nombre en `data-events/_list.json`. Con `oculto` se puede esconder.
- **Fraka del mes:** un archivo en `fdm-arch/` y su nombre en `fdm-arch/_list.json`.
- **Etiquetas:** en `frk_plus.json` van `lista`, `user`, `etiquetas`, `degradado` (dos colores) y `opacidad` (0 a 35).
- **Baneos:** nombres en `_baneos.json` y `_lvl_baneos.json`.

## Instalación del backend

Solo hace falta para montar el proyecto desde cero.

1. Crear un proyecto en Supabase y activar el inicio de sesión con Discord.
2. Ejecutar en el SQL Editor, en orden: `01_schema.sql`, `02_seed_names.sql` (nombres iniciales, opcional), `03_records_queue.sql` y `04_restore.sql`.
3. Desplegar las Edge Functions. Los nombres publicados tienen que coincidir con los de `assets/js/auth.js`:

   | Código | Nombre en Supabase |
   |---|---|
   | `supabase/functions/clever-endpoint` | `clever-endpoint` |
   | `supabase/functions/profiles` | `rapid-service` |

4. Cargar los secretos:

   | Secreto | Uso |
   |---|---|
   | `DISCORD_BOT_TOKEN` | Bot que consulta los roles |
   | `DISCORD_GUILD_ID` | Servidor de Discord |
   | `ROLE_ID_MOD`, `ROLE_ID_VIP`, `ROLE_ID_RISING` | Roles de acceso |
   | `ROLE_ID_ADMIN` | Rol para backups |
   | `ALLOWED_ORIGINS` | Direcciones que pueden llamar a las funciones |
   | `MOD_WEBHOOK_URL`, `ROLE_ID_HELPER` | Avisos a List Helpers (opcional) |

5. Poner la URL y la clave publicable en `assets/js/supabase-config.js`.

> Nunca subir al repositorio el token del bot, la clave secreta de Supabase, las URL de webhooks ni archivos de backup.

## Automatizaciones

- **Avisos en Discord** (`anuncios.yml`): al subir cambios en `data-lvl/` o `data-rising/`, anuncia niveles y records nuevos. Necesita el secreto `DISCORD_WEBHOOK_URL` en GitHub.
- **Keepalive** (`keepalive.yml`): una consulta diaria para que Supabase no pause el proyecto. GitHub desactiva esta tarea si el repositorio pasa 60 días sin actividad.

## Backups y restauración

- Desde el Panel de Mods, un Admin descarga la copia o la restaura.
- Si la web no funciona, `tools/restaurar.html` genera el SQL para pegar en Supabase.
- El backup no incluye los niveles ni los records publicados: esos están en el historial de Git.

## Soporte responsivo

Funciona en computadora y celular: en pantallas chicas la navegación pasa a un menú desplegable y los diseños se reorganizan.

## Uso local

1. Abrir la carpeta con un servidor local (por ejemplo, **Live Server** de VS Code). Abrir `index.html` con doble clic no carga los datos.
2. Para probar el inicio de sesión en local, agregar esa dirección a `ALLOWED_ORIGINS` y a las URL de redirección de Supabase.

## Notas

- La navegación usa el `#` de la dirección, así que cada sección se puede enlazar.
- La clave que figura en `supabase-config.js` es la publicable: está pensada para estar a la vista. La protección está en los permisos de la base y en las Edge Functions.
