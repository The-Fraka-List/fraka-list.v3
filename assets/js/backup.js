// Pestañas "Database backup" y "Restaurar backup" del Panel de Mods (solo rol Admin).
// Es solo la vista: la Edge Function comprueba el rol Admin en Discord en cada acción.
import { h, errorText } from './fp-ui.js';

const TABLES = ['persons', 'profiles', 'aliases', 'claim_requests', 'record_submissions', 'audit_log', 'accounts'];

const section = (title, ...items) => [h('div', { class: 'fp-card__title', text: title }), ...items];
const text = (t) => h('p', { class: 'fp-muted', text: t });
const list = (tag, items) => h(tag, { class: 'fp-muted' }, items.map((t) => h('li', { text: t })));
const message = (t) => window.frakaAuth.showMessage(t);

// Pide el backup y lo descarga. Devuelve la cantidad de filas.
async function downloadBackup(call, prefix) {
    const backup = await call('export');
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const name = prefix + '-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
        '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.json';
    h('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return Object.values(backup.tables).reduce((n, t) => n + t.length, 0);
}

export function renderBackup(content, call) {
    const button = h('button', { type: 'button', class: 'btn btn--primary', text: 'Descargar backup' });
    button.addEventListener('click', async () => {
        button.disabled = true;
        button.textContent = 'Exportando…';
        try {
            const total = await downloadBackup(call, 'frk-backup');
            message('Backup descargado (' + total + ' filas). No lo subas a GitHub.');
        } catch (e) {
            message(errorText(e));
        }
        button.disabled = false;
        button.textContent = 'Descargar backup';
    });

    content.replaceChildren(h('div', { class: 'fp-card bk-doc' },
        section('Qué es',
            text('Un backup es una copia de la base de datos de la lista, guardada en un archivo .json en tu dispositivo. Es la red de seguridad: si algo se borra por error, se rompe o hay un problema con Supabase, con ese archivo se puede volver a como estaba.'),
            text('Descargarlo no cambia nada en la web. Se puede hacer todas las veces que quieras y mientras la gente la está usando.')),
        section('Qué incluye',
            list('ul', [
                'Cuentas: Discord de cada usuario, su rol y si está activa, oculta o baneada.',
                'Perfiles: nombres de records, en qué lista está cada uno, sus alias y con qué Discord está vinculado.',
                'Peticiones de vinculación, pendientes y resueltas.',
                'Envíos de records de todos los estados (pendientes, aprobados, rechazados, cancelados y caducados).',
                'Historial de acciones.',
            ])),
        section('Qué NO incluye',
            list('ul', [
                'Los niveles y los records publicados en la lista: están en los archivos del repositorio de GitHub, que guarda su propio historial.',
                'Imágenes, código de la web y secretos de Supabase.',
                'Los inicios de sesión de Supabase Auth.',
            ])),
        section('Cuándo hacer uno',
            list('ul', [
                'Antes de cambiar algo en la base de datos o en las funciones de Supabase.',
                'Antes de hacer muchos cambios seguidos (renombrar, desvincular, agregar alias).',
                'Cada cierto tiempo, por ejemplo una vez por semana.',
            ])),
        section('Cómo hacerlo',
            list('ol', [
                'Tocá "Descargar backup" y esperá a que baje el archivo frk-backup con la fecha y la hora.',
                'Guardalo en una carpeta privada, fuera del repositorio. Conviene tener una segunda copia en otro lugar.',
                'Conservá varios de fechas distintas: si un error tardó en notarse, el último puede tenerlo.',
            ])),
        section('Cuidado con el archivo',
            text('Tiene datos privados (IDs de Discord y mensajes). No lo subas a GitHub ni lo compartas por Discord. Quien lo tenga puede ver todos esos datos.')),
        h('div', { class: 'fp-actions' }, button)));
}

export async function renderRestore(content, call) {
    const { counts } = await call('backup_counts');
    if (!content.isConnected) return;

    let backup = null;
    const file = h('input', { type: 'file', class: 'fp-input', accept: '.json,application/json' });
    const summary = h('div', {});
    const confirm = h('input', { type: 'text', class: 'fp-input', placeholder: 'RESTAURAR', autocomplete: 'off' });
    const button = h('button', { type: 'button', class: 'btn btn--primary', text: 'Restaurar backup' });
    const result = h('div', {});
    const ready = () => { button.disabled = !backup || confirm.value.trim() !== 'RESTAURAR'; };
    ready();
    confirm.addEventListener('input', ready);

    file.addEventListener('change', async () => {
        backup = null;
        summary.replaceChildren();
        result.replaceChildren();
        confirm.value = '';
        ready();
        const chosen = file.files[0];
        if (!chosen) return;
        try {
            const data = JSON.parse(await chosen.text());
            if (data.version !== 1 || !TABLES.every((t) => Array.isArray(data.tables && data.tables[t]))) {
                throw new Error('No es un backup de la Fraka List.');
            }
            backup = data;
            summary.replaceChildren(
                text('Fecha del backup: ' + new Date(data.exported_at).toLocaleString('es-AR')),
                h('table', { class: 'lo-table' },
                    h('tr', {}, h('th', { text: 'Ahora' }), h('th', { text: 'Backup' }), h('th', { text: 'Tabla' })),
                    TABLES.map((t) => h('tr', {},
                        h('td', { text: String(counts[t]) }),
                        h('td', { text: String(data.tables[t].length) }),
                        h('td', { text: t })))));
        } catch (e) {
            summary.replaceChildren(h('div', { class: 'fp-error', text: e instanceof SyntaxError ? 'El archivo no es un JSON válido.' : e.message }));
        }
        ready();
    });

    button.addEventListener('click', async () => {
        button.disabled = true;
        file.disabled = true;
        try {
            button.textContent = 'Guardando el estado actual…';
            await downloadBackup(call, 'frk-antes-de-restaurar'); // si esto falla, no se restaura
            button.textContent = 'Restaurando…';
            const done = await call('restore', { backup, confirm: 'RESTAURAR' });
            result.replaceChildren(
                text('Restauración completa. Recargá la página.'),
                done.skipped.length
                    ? text('Cuentas no recuperadas (se crean solas cuando vuelvan a entrar): ' + done.skipped.join(', '))
                    : text('Se recuperaron todas las cuentas.'));
            message('Backup restaurado.');
            if (window.FrakaProfiles) window.FrakaProfiles.reload();
            confirm.value = '';
        } catch (e) {
            // Si se cortó la conexión, la restauración pudo completarse igual: hay que mirar el Historial.
            result.replaceChildren(h('div', { class: 'fp-error', text: errorText(e) +
                (e.code === 'network' ? ' Revisá en Historial si aparece "Backup restaurado" antes de reintentar.' : '') }));
        }
        button.textContent = 'Restaurar backup';
        file.disabled = false;
        ready();
    });

    content.replaceChildren(h('div', { class: 'fp-card bk-doc' },
        section('Qué hace',
            text('Reemplaza toda la base de datos por el contenido de un archivo de backup. No mezcla ni suma: borra lo que hay ahora y carga lo del archivo.'),
            text('El cambio se hace directo desde acá y en el momento. No hay que copiar ni ejecutar nada en Supabase.')),
        section('Cuándo usarlo',
            text('Solo si hay un daño real: datos borrados por error, muchos perfiles mal editados o tablas rotas. Para un problema chico (un alias, un nombre, un vínculo) es mejor corregirlo desde la pestaña Personas.')),
        section('Qué se pierde',
            text('Todo lo que se haya hecho después de la fecha del archivo:'),
            list('ul', [
                'Envíos de records, peticiones, vínculos, alias y cambios de nombre posteriores.',
                'Baneos y cambios de estado posteriores: esa persona vuelve a como estaba.',
                'Cuentas nuevas: se vuelven a crear cuando esa persona entre otra vez.',
                'Los envíos que se revisaron después pueden volver a aparecer como pendientes. Antes de aprobarlos, fijate que el record no esté ya en la lista.',
            ]),
            text('Los niveles y records publicados no cambian, porque están en GitHub.')),
        section('Pasos',
            list('ol', [
                'Avisá a los demás Mods y elegí un momento con poca actividad.',
                'Elegí el archivo frk-backup correcto y revisá su fecha.',
                'Compará la tabla: "Ahora" es lo que hay y "Backup" lo que va a quedar. Si un número del backup es mucho menor, frená y revisá que sea el archivo correcto.',
                'Escribí RESTAURAR, en mayúsculas, para habilitar el botón.',
                'Tocá "Restaurar backup". Primero se descarga solo el archivo frk-antes-de-restaurar: guardalo.',
                'Esperá el mensaje "Restauración completa", recargá la página y revisá Personas e Historial.',
            ])),
        section('Cómo deshacerlo',
            text('No hay botón de deshacer. Para volver atrás, restaurá el archivo frk-antes-de-restaurar que se descargó.')),
        section('Si algo falla',
            list('ul', [
                'Si aparece "No se cambió nada", la base quedó como estaba.',
                'Si se cortó la conexión, mirá en Historial si figura "Backup restaurado" antes de reintentar.',
                'Si aparecen "cuentas no recuperadas", se crean solas cuando esas personas vuelvan a entrar. Si alguna estaba baneada, hay que volver a banearla.',
                'Si la web no abre o no podés iniciar sesión, usá tools/restaurar.html del repositorio.',
                'Los archivos de más de 6 MB no entran por acá: usá tools/restaurar.html.',
            ])),
        file, summary, confirm,
        h('div', { class: 'fp-actions' }, button),
        result));
}
