// Panel de Mods: pantalla propia en #mods. Módulo ES. Se abre con window.frakaModPanel.open().
// Es solo una vista: cada acción la valida la Edge Function (rol Mod comprobado en vivo con Discord).
import { h, fmtDate, fmtRemaining, errorText, openModal, ask, badge } from './fp-ui.js';
import { recordSnippet, levelPath, openGeneratorFor, levelFileObject, copyText, statusBadge, listLabel } from './records.js';
import { renderListOrder } from './list-order.js';

const LIST_LABELS = { main: 'Lista', rising: 'Rising' };
const ACTION_LABELS = {
    person_created: 'Persona creada', claim_requested: 'Petición enviada', claim_approved: 'Petición aprobada',
    claim_rejected: 'Petición rechazada', claim_cancelled: 'Petición cancelada', claim_confirmed: 'Vinculación confirmada',
    unlink: 'Desvinculado', renamed: 'Renombrado', alias_added: 'Alias añadido',
    record_submitted: 'Record enviado', record_cancelled: 'Envío cancelado',
    record_approved: 'Record aprobado', record_rejected: 'Record rechazado',
    backup_exported: 'Backup exportado',
};

function who(a) {
    if (!a) return '—';
    return (a.display_name || a.username || '?') + (a.username ? ' (@' + a.username + ')' : '');
}

function countRecords(nameKey, lists) {
    // Cuenta records en los JSON ya cargados por main.js (solo informativo para el Mod).
    const data = window.frakaData && window.frakaData.getLevels && window.frakaData.getLevels();
    const fp = window.FrakaProfiles;
    if (!data || !fp || !levelsLoaded()) return null;
    let n = 0;
    for (const [list, levels] of Object.entries(data)) {
        if (lists && !lists.includes(list)) continue;
        for (const lvl of levels || []) {
            for (const rec of (lvl && lvl.records) || []) {
                if (fp.normalize(fp.canonicalName(rec.user)) === nameKey) n++;
            }
        }
    }
    return n;
}

// main.js carga los niveles de forma asíncrona: al recargar en #mods pueden no estar todavía.
function levelsLoaded() {
    const data = window.frakaData && window.frakaData.getLevels && window.frakaData.getLevels();
    return !!data && Object.values(data).some((levels) => levels && levels.length > 0);
}

let popup = null; // popup de un record abierto

// Dibuja el panel dentro de "root". Solo se llama con una cuenta Mod.
function mount(root) {
    const auth = window.frakaAuth;
    const call = (action, body) => auth.callProfiles(action, body);

    const tabs = { requests: 'Peticiones', records: 'Records', people: 'Personas', audit: 'Historial', order: 'Orden de lista', backup: 'Database backup' };
    const nav = h('div', { class: 'fp-tabs', role: 'tablist' });
    const content = h('div', { class: 'fp-tabcontent' });
    root.replaceChildren(h('div', { class: 'fp-page' },
        // Mismo título que FRK-EVENTS (clases de events.css): "FRK-" en blanco y "MODS" en rojo.
        h('div', { class: 'ev-hero' }, h('h1', { class: 'ev-hero__title', text: 'FRK-' }, h('span', { class: 'text-accent', text: 'MODS' }))),
        nav, content));
    let current = 'requests';

    function setTab(name) {
        current = name;
        nav.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
        load();
    }
    Object.entries(tabs).forEach(([k, label]) => {
        nav.appendChild(h('button', { type: 'button', class: 'fp-tab', 'data-tab': k, role: 'tab', text: label, onclick: () => setTab(k) }));
    });

    // Avisos: al ver una pestaña se marca como vista; los puntos de las pestañas siguen a los avisos.
    function markSeenLatest(section, stamps) {
        if (!window.frakaNotify || !stamps.length) return;
        window.frakaNotify.markSeen(section, stamps.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a)));
    }
    function tabDots() {
        if (!window.frakaNotify) return;
        nav.querySelectorAll('.fp-tab').forEach((b) => {
            const k = b.dataset.tab;
            b.classList.toggle('fp-tab--new', (k === 'requests' || k === 'records') && window.frakaNotify.count(k) > 0);
        });
    }
    if (window.frakaNotify) {
        const off = window.frakaNotify.onChange(() => { if (!nav.isConnected) off(); else tabDots(); });
        tabDots();
    }

    async function guarded(fn) {
        try { await fn(); } catch (e) {
            auth.showMessage(errorText(e));
        }
    }

    async function load() {
        content.replaceChildren(h('p', { class: 'fp-muted', text: 'Cargando…' }));
        try {
            if (current === 'requests') await renderRequests();
            else if (current === 'records') await renderRecords();
            else if (current === 'people') await renderPeople();
            else if (current === 'backup') renderBackup();
            else if (current === 'order') await renderListOrder(content, () => current === 'order' && content.isConnected);
            else await renderAudit();
        } catch (e) {
            content.replaceChildren(h('div', { class: 'fp-error', text: errorText(e) }));
        }
    }

    function renderBackup() {
        const section = (title, ...items) => [h('div', { class: 'fp-card__title', text: title }), ...items];
        const text = (t) => h('p', { class: 'fp-muted', text: t });
        const list = (tag, items) => h(tag, { class: 'fp-muted' }, items.map((t) => h('li', { text: t })));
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
                ])),
            section('Importante',
                text('El archivo tiene datos privados (IDs de Discord y mensajes). No lo subas a GitHub ni lo compartas por Discord.'),
                text('Por ahora solo se puede descargar. La herramienta para restaurar todavía no está hecha.')),
            h('div', { class: 'fp-actions' },
                h('button', { type: 'button', class: 'btn btn--primary', text: 'Descargar backup', onclick: (e) => exportBackup(e.currentTarget) }))));
    }

    // Descarga todas las tablas en un .json. Contiene datos privados: no subirlo al repo.
    async function exportBackup(button) {
        button.disabled = true;
        button.textContent = 'Exportando…';
        await guarded(async () => {
            const backup = await call('export');
            const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
            const d = new Date();
            const pad = (n) => String(n).padStart(2, '0');
            const name = 'frk-backup-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.json';
            h('a', { href: url, download: name }).click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            const total = Object.values(backup.tables).reduce((n, t) => n + t.length, 0);
            auth.showMessage('Backup descargado (' + total + ' filas). No lo subas a GitHub.');
        });
        button.disabled = false;
        button.textContent = 'Descargar backup';
    }

    async function renderRequests() {
        const { requests } = await call('mod_requests'); if (current !== 'requests' || !content.isConnected) return;
        markSeenLatest('requests', requests.map((r) => r.created_at));
        if (!requests.length) { content.replaceChildren(h('p', { class: 'fp-muted', text: 'No hay peticiones abiertas.' })); return; }
        content.replaceChildren(...requests.map((r) => {
            const t = r.target || {};
            const n = countRecords(t.name_key, t.lists);
            const isPending = r.status === 'pending';
            const card = h('div', { class: 'fp-card' },
                h('div', { class: 'fp-card__title' }, '#' + t.record_name, ' ', badge(isPending ? 'Pendiente' : 'Aprobada, esperando al usuario', r.status)),
                h('div', { class: 'fp-muted', text: 'Pide: ' + who(r.requester) + ' · rol ' + (r.requester && r.requester.role) }),
                h('div', { class: 'fp-muted', text: 'Listas del perfil: ' + (t.lists || []).map((l) => LIST_LABELS[l] || l).join(' + ') + (n === null ? '' : ' · ' + n + ' records') }),
                h('div', { class: 'fp-muted', text: 'Enviada ' + fmtDate(r.created_at) + ' · ' + (isPending ? 'caduca en ' + fmtRemaining(r.expires_at) : 'confirmación en ' + fmtRemaining(r.approval_expires_at)) }),
                r.message ? h('blockquote', { class: 'fp-quote', text: r.message }) : null);
            if (isPending) {
                const decide = (approve) => guarded(async () => {
                    const note = await ask(approve ? 'Aprobar petición' : 'Rechazar petición', {
                        label: approve ? 'Nota (opcional)' : 'Motivo del rechazo', required: !approve,
                        confirmText: approve ? 'Aprobar' : 'Rechazar',
                    });
                    if (note === null) return;
                    await call('review_claim', { request_id: r.id, approve, note: note || undefined });
                    auth.showMessage(approve ? 'Aprobada: el perfil ya quedó vinculado.' : 'Petición rechazada.');
                    if (approve && window.FrakaProfiles) window.FrakaProfiles.reload();
                    await load();
                });
                card.append(h('div', { class: 'fp-actions' },
                    h('button', { type: 'button', class: 'btn btn--secondary', text: 'Rechazar', onclick: () => decide(false) }),
                    h('button', { type: 'button', class: 'btn btn--primary', text: 'Aprobar', onclick: () => decide(true) })));
                card.append(h('div', { class: 'fp-muted fp-small', text: 'No puedes resolver tu propia petición (el servidor lo impide).' }));
            }
            return card;
        }));
    }

    // ── Records (fase 3) ─────────────────────────────────────────────────────
    let showClosed = false;

    function setRecordsBadge(n) {
        const btn = nav.querySelector('[data-tab="records"]');
        if (btn) btn.textContent = 'Records' + (n > 0 ? ' (' + n + ')' : '');
    }

    function levelInfo(r) {
        const data = window.frakaData && window.frakaData.getLevels && window.frakaData.getLevels();
        const arr = (data && data[r.list]) || [];
        const stem = (lvl) => String(lvl._file || '').split('/').pop().replace(/\.json$/i, '');
        return {
            loaded: arr.length > 0,
            byFile: arr.find((l) => stem(l).toLowerCase() === String(r.level_file).toLowerCase()) || null,
            byId: r.kind === 'new' && r.level_data ? arr.find((l) => String(l.id) === String(r.level_data.id)) || null : null,
        };
    }

    function snippetBox(r) {
        const code = h('pre', { class: 'fp-code', text: recordSnippet(r) });
        const status = h('span', { class: 'fp-muted fp-small' });
        const btn = h('button', {
            type: 'button', class: 'btn btn--secondary', text: 'Copiar bloque',
            onclick: async () => { status.textContent = (await copyText(recordSnippet(r))) ? 'Copiado.' : 'No se pudo copiar, selecciónalo a mano.'; },
        });
        return h('div', { class: 'fp-card fp-card--soft' },
            h('div', { class: 'fp-muted', text: 'Añade este bloque al final de "records" en ' + levelPath(r) + ' (con una coma tras el bloque anterior):' }),
            code, h('div', { class: 'fp-actions fp-actions--left' }, btn, status));
    }

    function newLevelBox(r) {
        const d = r.level_data || {};
        const status = h('span', { class: 'fp-muted fp-small' });
        const open = () => {
            const w = window.open('about:blank', '_blank');
            if (!openGeneratorFor(r, w)) status.textContent = 'No se pudo abrir el generador. Usa "Copiar JSON del nivel".';
        };
        return h('div', { class: 'fp-card fp-card--soft' },
            h('div', { class: 'fp-muted', text: 'Archivo: ' + levelPath(r) + ' (y añadirlo a _list.json en el puesto que corresponda).' }),
            h('div', { class: 'fp-actions fp-actions--left' },
                h('button', { type: 'button', class: 'btn btn--secondary', text: 'Abrir en el generador', onclick: open }),
                h('button', {
                    type: 'button', class: 'btn btn--secondary', text: 'Copiar JSON del nivel',
                    onclick: async () => { status.textContent = (await copyText(JSON.stringify(levelFileObject(r), null, 4))) ? 'Copiado.' : 'No se pudo copiar.'; },
                }), status));
    }

    function recordDetails(r) {
        const info = levelInfo(r);
        const nodes = [];
        if (r.kind === 'existing') {
            nodes.push(h('div', { class: 'fp-muted', text: 'Record: ' + r.percent + '% · ' + r.hz + ' Hz' }));
            if (info.loaded && !info.byFile) nodes.push(h('div', { class: 'fp-error', text: 'Ese nivel no existe en ' + listLabel(r.list) + ': revisa el nombre de archivo.' }));
            const fp = window.FrakaProfiles;
            if (info.byFile && fp && (info.byFile.records || []).some((x) => fp.sameName(x.user, r.user_name))) {
                nodes.push(h('div', { class: 'fp-muted fp-small', text: 'Aviso: esta persona ya tiene un record en ese nivel.' }));
            }
        } else {
            const d = r.level_data || {};
            nodes.push(h('div', { class: 'fp-muted', text: 'Nivel nuevo: ' + d.name + ' · ID ' + d.id + ' · autor ' + d.author }));
            nodes.push(h('div', { class: 'fp-muted', text: 'Creators: ' + (d.creators || []).join(', ') + ' · verificador: ' + d.verifier }));
            nodes.push(h('div', { class: 'fp-muted', text: '% para calificar: ' + d.percentToQualify + ' · contraseña: ' + (d.password || '—') + ' · record: ' + r.percent + '% · ' + r.hz + ' Hz' }));
            if (info.byId) nodes.push(h('div', { class: 'fp-error', text: 'Ya existe un nivel con ese ID en ' + listLabel(r.list) + ': ' + info.byId.name + '.' }));
            if (info.byFile) nodes.push(h('div', { class: 'fp-error', text: 'Ya existe un archivo con ese nombre en ' + listLabel(r.list) + '.' }));
        }
        if (/^https:\/\/\S+$/.test(r.link || '')) nodes.push(h('a', { class: 'fp-link', href: r.link, target: '_blank', rel: 'noopener noreferrer', text: r.kind === 'new' ? 'Ver video de verificación' : 'Ver video del record' }));
        if (r.note) nodes.push(h('blockquote', { class: 'fp-quote', text: r.note }));
        return nodes;
    }

    function recordBadges(r) {
        return [badge(listLabel(r.list)), badge(r.kind === 'new' ? 'Nivel nuevo' : 'Record nuevo'), statusBadge(r.status),
            r.mine ? badge('Tuyo') : null, r.self_review ? badge('Autoaprobado') : null];
    }

    function submitterLines(r) {
        const open = r.status === 'pending' || r.status === 'in_review';
        return [
            h('div', { class: 'fp-muted', text: 'Envía: ' + who(r.submitter) + ' · rol ' + ((r.submitter && r.submitter.role) || '?') + ' · se registrará como #' + r.user_name }),
            h('div', { class: 'fp-muted fp-small', text: 'Enviado ' + fmtDate(r.created_at) + (open ? ' · caduca en ' + fmtRemaining(r.expires_at) : '') }),
        ];
    }

    // Envío ya aprobado: solo consulta, no bloquea nada.
    function openApproved(r) {
        const pm = openModal('Record aprobado', { wide: true });
        pm.body.append(
            h('div', { class: 'fp-card__title' }, r.level_file, ' ', recordBadges(r)),
            ...submitterLines(r), ...recordDetails(r),
            r.kind === 'new' ? newLevelBox(r) : snippetBox(r));
        popup = pm;
        pm.onClose = () => { popup = null; };
    }

    // Revisión de un envío ya bloqueado a mi nombre. Todo ocurre en este mismo popup.
    // Cerrarlo sin decidir libera el envío para otro Mod.
    function openReview(r) {
        let view = 'review'; // 'review' | 'reject' | 'done'
        let busy = false;    // con una petición en curso no se puede cerrar
        const pm = openModal('Revisar record', {
            wide: true,
            beforeDismiss: (reason) => {
                if (busy) return false;
                if (view === 'reject' && reason === 'esc') { showReview(); return false; }
                return !(view === 'reject' && reason === 'outside'); // no perder el motivo por un clic fuera
            },
        });
        popup = pm;
        pm.onClose = () => {
            popup = null;
            const release = view === 'done' ? Promise.resolve() : call('release_record_review', { record_id: r.id });
            release.catch((e) => auth.showMessage(errorText(e))).then(() => { if (content.isConnected) load(); });
        };

        const errorBox = () => h('div', { class: 'fp-error', hidden: true });
        async function send(err, buttons, body) {
            busy = true;
            err.hidden = true;
            buttons.forEach((b) => { b.disabled = true; });
            try {
                await call('finish_record_review', body);
                return true;
            } catch (e) {
                err.hidden = false;
                err.textContent = errorText(e);
                buttons.forEach((b) => { b.disabled = false; });
                return false;
            } finally {
                busy = false;
            }
        }

        function showReview() {
            view = 'review';
            const err = errorBox();
            const reject = h('button', { type: 'button', class: 'btn btn--secondary', text: 'Rechazar', onclick: () => showReject() });
            const approve = h('button', {
                type: 'button', class: 'btn btn--primary', text: 'Aprobar',
                onclick: async () => {
                    // La pestaña del generador se abre YA (dentro del clic) para que el navegador no la bloquee.
                    const win = r.kind === 'new' ? window.open('about:blank', '_blank') : null;
                    if (!await send(err, [approve, reject], { record_id: r.id, approve: true })) { if (win) win.close(); return; }
                    const opened = r.kind !== 'new' || openGeneratorFor(r, win);
                    showDone(opened);
                },
            });
            pm.body.replaceChildren(
                h('div', { class: 'fp-card__title' }, r.level_file, ' ', recordBadges({ ...r, status: 'in_review' })),
                ...submitterLines(r), ...recordDetails(r),
                r.kind === 'existing' ? snippetBox(r) : '',
                r.mine ? h('div', { class: 'fp-muted fp-small', text: 'Es tu propio envío: si lo apruebas queda marcado como autoaprobado.' }) : '',
                h('div', { class: 'fp-muted fp-small', text: 'Lo tienes bloqueado 15 minutos. Si cierras sin decidir, queda libre para otro Mod.' }),
                err,
                h('div', { class: 'fp-actions' }, reject, approve));
        }

        function showReject() {
            view = 'reject';
            const err = errorBox();
            const input = h('textarea', { class: 'fp-input', rows: '4', maxlength: '300', 'aria-label': 'Motivo del rechazo' });
            const back = h('button', { type: 'button', class: 'btn btn--secondary', text: 'Volver', onclick: () => showReview() });
            const ok = h('button', {
                type: 'button', class: 'btn btn--primary', text: 'Rechazar envío',
                onclick: async () => {
                    const note = input.value.trim();
                    if (note.length < 3) { err.hidden = false; err.textContent = 'Escribe el motivo del rechazo (mínimo 3 caracteres).'; return; }
                    if (!await send(err, [back, ok], { record_id: r.id, approve: false, note })) return;
                    view = 'done';
                    pm.close();
                    auth.showMessage('Envío rechazado.');
                },
            });
            pm.body.replaceChildren(
                h('div', { class: 'fp-card__title', text: 'Rechazar ' + r.level_file + ' de #' + r.user_name }),
                h('label', { class: 'fp-label', text: 'Motivo del rechazo (lo verá el usuario)' }),
                input, err,
                h('div', { class: 'fp-actions' }, back, ok));
            input.focus();
        }

        function showDone(generatorOpened) {
            view = 'done';
            pm.body.replaceChildren(
                h('div', { class: 'fp-card__title' }, r.level_file, ' ', badge('Aprobado', 'approved')),
                h('p', { class: 'fp-muted', text: 'Aprobado no significa publicado: no aparecerá en la web hasta que subas el archivo al repo.' }),
                generatorOpened ? '' : h('div', { class: 'fp-error', text: 'No se pudo abrir el generador. Usa el botón de abajo.' }),
                r.kind === 'new' ? newLevelBox(r) : snippetBox(r),
                h('div', { class: 'fp-actions' }, h('button', { type: 'button', class: 'btn btn--primary', text: 'Listo', onclick: () => pm.close() })));
        }

        showReview();
        pm.modal.querySelector('.fp-close').focus(); // para que Enter no vuelva a pulsar "Revisar"
    }

    // Bloquea el envío y, si se pudo, abre el popup.
    async function startReview(r, button) {
        button.disabled = true;
        try {
            await call('start_record_review', { record_id: r.id });
        } catch (e) {
            auth.showMessage(errorText(e));
            if (content.isConnected) await load();
            return;
        }
        button.disabled = false;
        // Si mientras tanto se salió del panel o de la pestaña, se suelta.
        if (!button.isConnected) { call('release_record_review', { record_id: r.id }).catch(() => {}); return; }
        if (!popup) openReview(r);
    }

    async function renderRecords() {
        const data = await call('mod_records', { include_closed: showClosed }); if (current !== 'records' || !content.isConnected) return;
        markSeenLatest('records', data.records.filter((r) => r.status === 'pending').map((r) => r.created_at));
        setRecordsBadge(data.pending_count);
        const toggle = h('input', { type: 'checkbox', checked: showClosed || null });
        toggle.addEventListener('change', () => { showClosed = toggle.checked; load(); });
        const toolbar = h('label', { class: 'fp-radio' }, toggle, h('span', { text: 'Mostrar resueltos' }));
        if (!data.records.length) {
            content.replaceChildren(toolbar, h('p', { class: 'fp-muted', text: showClosed ? 'No hay envíos.' : 'No hay envíos por revisar.' }));
            return;
        }

        content.replaceChildren(toolbar, ...data.records.map((r) => {
            const card = h('div', { class: 'fp-card' },
                h('div', { class: 'fp-card__title' }, r.level_file, ' ', recordBadges(r)),
                ...submitterLines(r),
                r.review_note ? h('div', { class: 'fp-muted fp-small', text: 'Nota de revisión: ' + r.review_note }) : null);

            const action = (text, cls, onClick) => card.append(h('div', { class: 'fp-actions' },
                h('button', { type: 'button', class: 'btn ' + cls, text, onclick: (e) => onClick(e.currentTarget) })));

            if (r.status === 'pending') {
                action('Revisar', 'btn--primary', (b) => startReview(r, b));
            } else if (r.status === 'in_review' && r.locked_by_me) {
                action('Continuar revisión', 'btn--primary', (b) => startReview(r, b));
            } else if (r.status === 'in_review') {
                card.append(
                    h('div', { class: 'fp-muted fp-small' }, 'Lo está revisando: ',
                        h('strong', { class: 'text-accent', text: r.reviewer_name || 'otro Mod' })),
                    h('div', { class: 'fp-muted fp-small', text: 'Bloqueado hasta ' + fmtDate(r.review_expires_at) }));
            } else if (r.status === 'approved') {
                action('Ver detalles', 'btn--secondary', () => openApproved(r));
            }
            return card;
        }));
    }

    async function renderPeople() {
        const { people } = await call('mod_people'); if (current !== 'people' || !content.isConnected) return;
        const search = h('input', { type: 'search', class: 'fp-input', placeholder: 'Buscar por nombre, alias o @usuario…', 'aria-label': 'Buscar' });
        const list = h('div', { class: 'fp-list' });
        const norm = (s) => (window.FrakaProfiles ? window.FrakaProfiles.normalize(s) : String(s || '').toLowerCase());

        function row(p) {
            const acct = p.account;
            const handlers = [];
            if (p.origin === 'static' && p.claimed) {
                handlers.push(h('button', {
                    type: 'button', class: 'btn btn--secondary', text: 'Desvincular',
                    onclick: () => guarded(async () => {
                        const reason = await ask('Desvincular #' + p.record_name, { label: 'Motivo (opcional)', confirmText: 'Desvincular' });
                        if (reason === null) return;
                        await call('unlink', { person_id: p.id, reason: reason || undefined });
                        auth.showMessage('Perfil desvinculado. Los records no se tocan.');
                        await load();
                    }),
                }));
            }
            handlers.push(h('button', {
                type: 'button', class: 'btn btn--secondary', text: 'Renombrar',
                onclick: () => guarded(async () => {
                    const nn = await ask('Renombrar #' + p.record_name, { label: 'Nuevo nombre (el actual pasa a ser alias)', required: true, confirmText: 'Renombrar', maxLength: 40 });
                    if (!nn) return;
                    await call('rename', { person_id: p.id, new_name: nn });
                    auth.showMessage('Renombrado.');
                    if (window.FrakaProfiles) window.FrakaProfiles.reload();
                    await load();
                }),
            }));
            handlers.push(h('button', {
                type: 'button', class: 'btn btn--secondary', text: 'Añadir alias',
                onclick: () => guarded(async () => {
                    const al = await ask('Alias para #' + p.record_name, { label: 'Alias (así aparece en los JSON)', required: true, confirmText: 'Añadir', maxLength: 40 });
                    if (!al) return;
                    await call('add_alias', { person_id: p.id, alias: al });
                    auth.showMessage('Alias añadido.');
                    if (window.FrakaProfiles) window.FrakaProfiles.reload();
                    await load();
                }),
            }));
            return h('div', { class: 'fp-card' },
                h('div', { class: 'fp-card__title' }, '#' + p.record_name, ' ',
                    badge(p.origin === 'static' ? 'Estático' : 'Cuenta', p.origin),
                    p.claimed ? badge('Vinculado', 'confirmed') : null,
                    acct && acct.status !== 'active' ? badge(acct.status, 'rejected') : null),
                h('div', { class: 'fp-muted', text: (p.lists || []).map((l) => LIST_LABELS[l] || l).join(' + ') + (acct ? ' · ' + who(acct) + ' · rol ' + acct.role : ' · sin cuenta') }),
                p.aliases && p.aliases.length ? h('div', { class: 'fp-chips' }, p.aliases.map((a) => h('span', { class: 'fp-chip', text: a }))) : null,
                h('div', { class: 'fp-actions' }, handlers));
        }

        function draw() {
            const q = norm(search.value);
            const shown = people.filter((p) => !q
                || norm(p.record_name).includes(q)
                || (p.aliases || []).some((a) => norm(a).includes(q))
                || (p.account && (norm(p.account.username).includes(q) || norm(p.account.display_name).includes(q))));
            list.replaceChildren(...(shown.length ? shown.slice(0, 100).map(row) : [h('p', { class: 'fp-muted', text: 'Sin resultados.' })]));
        }
        search.addEventListener('input', draw);
        content.replaceChildren(search, list);
        draw();
    }

    async function renderAudit() {
        const { log } = await call('mod_audit', { limit: 100 }); if (current !== 'audit' || !content.isConnected) return;
        if (!log.length) { content.replaceChildren(h('p', { class: 'fp-muted', text: 'Sin actividad registrada.' })); return; }
        content.replaceChildren(h('div', { class: 'fp-list' }, log.map((e) => {
            const d = e.details && typeof e.details === 'object' ? e.details : {};
            const detail = Object.entries(d).map(([k, v]) => k + ': ' + (typeof v === 'object' ? JSON.stringify(v) : v)).join(' · ');
            return h('div', { class: 'fp-card fp-card--soft' },
                h('div', { class: 'fp-card__title', text: ACTION_LABELS[e.action] || e.action }),
                h('div', { class: 'fp-muted fp-small', text: fmtDate(e.at) + ' · actor ' + (e.actor_discord_id || 'sistema') }),
                detail ? h('div', { class: 'fp-muted fp-small', text: detail }) : null);
        })));
    }

    setTab('requests');
    // Contador de pendientes en la pestaña Records desde el principio (si falla, se ignora)
    call('mod_records').then((d) => setRecordsBadge(d.pending_count)).catch(() => {});

    // Si los niveles aún no habían cargado, se vuelve a pintar la pestaña cuando estén.
    if (!levelsLoaded()) {
        let tries = 0;
        const wait = setInterval(() => {
            if (!content.isConnected || ++tries > 60) { clearInterval(wait); return; }
            if (levelsLoaded()) { clearInterval(wait); if (current === 'requests' || current === 'records' || current === 'order') load(); }
        }, 500);
    }
}

// ── Ruta #mods ───────────────────────────────────────────────────────────
let mountedFor = null; // discord_id del Mod para el que está dibujado
let authAnswered = false;
let sessionTimer = null;

function onModsRoute() {
    return window.location.hash.replace(/^#\/*/, '').split('/')[0].toLowerCase() === 'mods';
}

function sync() {
    const root = document.getElementById('tab-mods');
    if (!root) return;
    clearTimeout(sessionTimer);
    if (!onModsRoute()) { mountedFor = null; root.replaceChildren(); if (popup) popup.close(); return; }

    const status = (text) => root.replaceChildren(h('div', { class: 'fp-page' }, h('p', { class: 'fp-muted fp-page__status', text })));
    const acc = window.frakaAuth && window.frakaAuth.getAccount();
    if (acc && acc.role === 'mod') {
        if (mountedFor !== acc.discord_id) { mountedFor = acc.discord_id; mount(root); }
        return;
    }
    mountedFor = null;
    if (popup) popup.close();
    const denied = 'Este apartado es solo para Mods. Inicia sesión con una cuenta Mod.';
    if (acc || authAnswered) { status(denied); return; }
    status('Comprobando tu sesión…');
    sessionTimer = setTimeout(() => status(denied), 8000);
}

function open() {
    if (!onModsRoute()) { window.location.hash = 'mods'; return; } // hashchange llama a sync()
    mountedFor = null; // ya estaba en el panel: se vuelve a cargar
    sync();
}

window.addEventListener('hashchange', sync);
window.addEventListener('fraka-auth-change', () => { authAnswered = true; sync(); });
window.frakaModPanel = { open };
sync();
