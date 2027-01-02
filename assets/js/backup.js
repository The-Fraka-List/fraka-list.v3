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

    content.replaceChildren(h('div', { class: 'fp-card' },
        section('Qué es',
            text('Una copia de la base de datos de la lista en un archivo .json. Sirve para recuperar la información si se borra algo por error o si hay un problema con Supabase.')),
        section('Qué incluye',
            list('ul', [
                'Cuentas (Discord, rol y estado).',
                'Perfiles, sus listas y sus alias.',
                'Peticiones de vinculación.',
                'Envíos de records, con su estado.',
                'Historial de acciones.',
            ]),
            text('No incluye los niveles ni los records ya aceptados: esos están en los archivos del repositorio de GitHub.')),
        section('Cómo usarlo',
            list('ol', [
                'Tocá "Descargar backup" y esperá a que baje el archivo.',
                'Guardalo en una carpeta privada, fuera del repositorio.',
                'Hacé uno nuevo antes de tocar la base de datos o la función, y también cada cierto tiempo.',
                'Conservá varios de fechas distintas, no solo el último.',
                'Para recuperarlo usá la pestaña "Restaurar backup". Si la web no funciona, usá tools/restaurar.html.',
            ])),
        section('Importante',
            text('El archivo tiene datos privados (IDs de Discord y mensajes). No lo subas a GitHub ni lo compartas por Discord.')),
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

    content.replaceChildren(h('div', { class: 'fp-card' },
        section('Qué hace',
            text('Reemplaza toda la base de datos con el contenido de un backup. Lo que se haya cargado después de la fecha del archivo se pierde, incluidos baneos y cambios de rol guardados.')),
        section('Pasos',
            list('ol', [
                'Elegí un archivo frk-backup-….json y compará las cantidades.',
                'Escribí RESTAURAR para habilitar el botón.',
                'Antes de restaurar se descarga solo una copia del estado actual. Guardala.',
            ])),
        file, summary, confirm,
        h('div', { class: 'fp-actions' }, button),
        result));
}
