// Panel de Mods · pestaña "Orden de lista": compara el puesto de la Fraka List con el de la AREDL.
// Solo lee datos (niveles ya cargados por main.js + API pública de la AREDL). No guarda ni modifica nada.
import { h, errorText, openModal } from './fp-ui.js';
import { copyText } from './records.js';

const AREDL_URL = 'https://api.aredl.net/v2/api/aredl/levels';
const MAIN_SIZE = 150; // del 151 en adelante es Legacy
let cache = null; // { positions: Map(ID -> puesto AREDL), levels: [{ id, name, position }] }; dura hasta recargar la página

async function aredlData() {
    if (cache) return cache;
    const res = await fetch(AREDL_URL, { cache: 'reload' }); // sin copia vieja al actualizar
    if (!res.ok) throw new Error('La AREDL respondió con error ' + res.status + '.');
    const byId = new Map();
    const levels = [];
    for (const lvl of await res.json()) {
        const entry = { id: String(lvl.level_id), name: String(lvl.name || ''), position: lvl.position ?? null, two: !!lvl.two_player };
        levels.push(entry);
        // Los niveles 2 player comparten ID con la versión solo: manda la versión solo.
        if (!byId.has(entry.id) || !entry.two) byId.set(entry.id, entry);
    }
    cache = { positions: new Map([...byId].map(([id, l]) => [id, l.position])), levels };
    return cache;
}

function aredlErrorText(e) {
    return e instanceof TypeError ? 'No se pudo conectar con la AREDL. Prueba de nuevo en un momento.' : errorText(e);
}

function frakaLevels() {
    const data = window.frakaData && window.frakaData.getLevels && window.frakaData.getLevels();
    return (data && data.main) || [];
}

// Devuelve los índices que YA están en orden: la secuencia creciente más larga de puestos AREDL.
// Así se marca la menor cantidad posible de niveles. En empate se respeta el de más arriba.
export function inOrder(values) {
    const from = new Array(values.length).fill(1); // largo de la mejor secuencia que empieza en i
    for (let i = values.length - 1; i >= 0; i--) {
        for (let j = i + 1; j < values.length; j++) {
            if (values[j] > values[i]) from[i] = Math.max(from[i], from[j] + 1);
        }
    }
    let left = from.reduce((a, b) => Math.max(a, b), 0);
    let last = -Infinity;
    const keep = new Set();
    for (let i = 0; i < values.length && left > 0; i++) {
        if (from[i] === left && values[i] > last) { keep.add(i); last = values[i]; left--; }
    }
    return keep;
}

// Marca cada nivel mal ubicado y calcula entre qué niveles bien ordenados debería ir.
export function analyze(rows) {
    const ranked = rows.filter((r) => r.aredl !== null);
    const keep = inOrder(ranked.map((r) => r.aredl));
    const good = ranked.filter((_, i) => keep.has(i));
    ranked.forEach((row, i) => {
        if (keep.has(i)) return;
        const above = [...good].reverse().find((g) => g.aredl < row.aredl);
        const below = good.find((g) => g.aredl > row.aredl);
        const up = !!below && below.rank < row.rank;
        const label = (g) => g.name + ' (#' + g.rank + ')';
        const where = above && below ? 'entre ' + label(above) + ' y ' + label(below)
            : below ? 'arriba de ' + label(below) : 'debajo de ' + label(above);
        row.hint = (up ? '↑ subir: ' : '↓ bajar: ') + where;
    });
    return rows;
}

// Filas de la Fraka List (de la #1 a la última, Legacy incluida) con su puesto AREDL y marcadas por analyze().
function buildRows(levels, positions) {
    return analyze([...levels].sort((a, b) => a.rank - b.rank)
        .map((lvl) => ({ id: String(lvl.id), rank: lvl.rank, name: lvl.name,
            file: String(lvl._file || '').replace(/^data-lvl\//, '').replace(/\.json$/, ''), aredl: positions.get(String(lvl.id)) ?? null })));
}

const simpleName = (text) => String(text).toLowerCase().replace(/[\s_]+/g, ' ').trim();

// Busca en la AREDL por ID o por nombre. Si no hay nombre exacto, devuelve los que lo contienen.
export function findLevels(query, levels) {
    const q = simpleName(query);
    if (!q) return [];
    let found = /^\d+$/.test(q) ? levels.filter((l) => l.id === q) : [];
    if (!found.length) found = levels.filter((l) => simpleName(l.name) === q);
    if (!found.length) found = levels.filter((l) => simpleName(l.name).includes(q));
    const unique = new Map();
    for (const l of found) if (!unique.has(l.id) || !l.two) unique.set(l.id, l);
    return [...unique.values()].sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity));
}

// Dónde va un nivel que NO está en la lista. Solo usa como referencia los niveles bien ordenados.
export function placeLevel(position, rows) {
    const good = rows.filter((r) => r.aredl !== null && !r.hint);
    const above = [...good].reverse().find((g) => g.aredl < position) || null;
    const below = good.find((g) => g.aredl > position) || null;
    const rank = above ? above.rank + 1 : 1;
    const between = rows.filter((r) => (!above || r.rank > above.rank) && (!below || r.rank < below.rank));
    return { above, below, rank, between };
}

// ID -> archivo de los niveles de _lvl_baneos.json: main.js no los carga, así que se leen aparte.
async function bannedLevels() {
    const readJson = async (url) => { const res = await fetch(url, { cache: 'no-store' }); return res.ok ? res.json() : null; };
    const map = new Map();
    const files = (await readJson('_lvl_baneos.json').catch(() => null)) || [];
    await Promise.all(files.map(async (file) => {
        const lvl = await readJson('data-lvl/' + encodeURIComponent(file) + '.json').catch(() => null);
        if (lvl && lvl.id) map.set(String(lvl.id), file);
    }));
    return map;
}

function compareResult(target, rows, banned) {
    const title = h('div', { class: 'fp-card__title', text: target.name + ' · ID ' + target.id });
    const line = (text, cls = 'fp-muted') => h('p', { class: cls, text });
    const card = (...nodes) => h('div', { class: 'fp-card' }, title, ...nodes);

    if (banned.has(target.id)) {
        return card(line('Este nivel ya tiene archivo (data-lvl/' + banned.get(target.id) + '.json), pero está en _lvl_baneos.json y por eso no aparece en la web.', 'fp-error'));
    }

    const existing = rows.find((r) => r.id === target.id);
    if (existing) {
        return card(
            line('Ya está en la lista en el #' + existing.rank + (existing.aredl === null ? '.' : ' (AREDL #' + existing.aredl + ').')),
            existing.aredl === null ? line('No tiene puesto en la AREDL, así que no se puede comparar.')
                : line(existing.hint ? 'Está mal ubicado. ' + existing.hint : 'Está bien ubicado.', existing.hint ? 'fp-error' : 'fp-muted'));
    }
    if (target.position === null) return card(line('Está en la AREDL pero no tiene puesto, así que no se puede comparar.'));

    const { above, below, rank, between } = placeLevel(target.position, rows);
    if (!above && !below) return card(line('No hay niveles con puesto AREDL para comparar.'));
    const label = (r) => r.name + ' (#' + r.rank + ')';
    const verdict = above && below ? target.name + ' va entre ' + label(above) + ' y ' + label(below) + '.'
        : below ? target.name + ' va arriba de ' + label(below) + ', como nuevo top 1.'
            : target.name + ' va debajo de ' + label(above) + '.';
    return card(
        line('AREDL #' + target.position),
        line(verdict, 'fp-big'),
        line('Entraría como #' + rank + (rank > MAIN_SIZE ? ' (Legacy).' : '.')),
        between.length ? line('En ese hueco hay niveles sin puesto AREDL o mal ubicados (' + between.map(label).join(', ') + '); revisa a mano el orden respecto a ellos.') : null,
        line(above ? 'En data-lvl/_list.json: justo después de "' + above.file + '".' : 'En data-lvl/_list.json: como primera entrada.'));
}

function openCompare(rows, aredlLevels) {
    const pm = openModal('Comparación', { wide: true });
    const input = h('input', { type: 'text', class: 'fp-input', placeholder: 'Nombre o ID del nivel', autocomplete: 'off', 'aria-label': 'Nombre o ID del nivel' });
    const result = h('div', { class: 'lo-result', 'aria-live': 'polite' });
    const banned = bannedLevels();
    const show = async (target) => result.replaceChildren(compareResult(target, rows, await banned));

    const search = (e) => {
        e.preventDefault();
        if (!input.value.trim()) { result.replaceChildren(h('div', { class: 'fp-error', text: 'Escribe un nombre o un ID.' })); return; }
        const found = findLevels(input.value, aredlLevels);
        if (!found.length) {
            result.replaceChildren(h('div', { class: 'fp-error', text: 'No se encontró en la AREDL. Revisa el nombre o usa el ID. Solo se pueden comparar extremes que estén en la AREDL.' }));
        } else if (found.length === 1) {
            show(found[0]);
        } else {
            result.replaceChildren(
                h('p', { class: 'fp-muted', text: 'Hay ' + found.length + ' coincidencias' + (found.length > 15 ? ', se muestran 15: escribe más del nombre o usa el ID.' : ', elige una:') }),
                ...found.slice(0, 15).map((l) => h('button', {
                    type: 'button', class: 'btn btn--secondary', onclick: () => show(l),
                    text: l.name + ' · ID ' + l.id + (l.position === null ? '' : ' · AREDL #' + l.position),
                })));
        }
    };

    pm.body.append(
        h('p', { class: 'fp-muted', text: 'Escribe un nivel para ver en qué puesto de la lista principal le toca según la AREDL.' }),
        h('form', { class: 'lo-search', onsubmit: search }, input, h('button', { type: 'submit', class: 'btn btn--primary', text: 'Comparar' })),
        result);
    input.focus();
}

// Reordena las entradas de _list.json según la AREDL. Solo se mueven los niveles con puesto AREDL,
// intercambiando lugares entre ellos: los sin rate, baneados o no cargados quedan donde estaban.
export function correctedList(entries, aredlByFile) {
    const sorted = entries.filter((e) => aredlByFile.has(e)).sort((a, b) => aredlByFile.get(a) - aredlByFile.get(b));
    let next = 0;
    return entries.map((e) => (aredlByFile.has(e) ? sorted[next++] : e));
}

let onlyWrong = false;

export async function renderListOrder(content, stillCurrent) {
    const levels = frakaLevels();
    if (!levels.length) { content.replaceChildren(h('p', { class: 'fp-muted', text: 'Los niveles todavía se están cargando…' })); return; }

    const refresh = async () => {
        cache = null;
        content.replaceChildren(h('p', { class: 'fp-muted', text: 'Consultando la AREDL…' }));
        await renderListOrder(content, stillCurrent);
    };
    const button = h('button', { type: 'button', class: 'btn btn--secondary', text: 'Actualizar', onclick: refresh });

    let aredl;
    try {
        aredl = await aredlData();
    } catch (e) {
        if (!stillCurrent()) return;
        content.replaceChildren(h('div', { class: 'fp-error', text: aredlErrorText(e) }), button);
        return;
    }
    if (!stillCurrent()) return;

    const rows = buildRows(levels, aredl.positions);
    const wrong = rows.filter((r) => r.hint).length;
    const missing = rows.filter((r) => r.aredl === null).length;

    const body = h('tbody', {});
    const draw = () => {
        const out = [];
        let legacy = false;
        for (const r of rows) {
            if (onlyWrong && !r.hint) continue;
            if (!legacy && r.rank > MAIN_SIZE) {
                legacy = true;
                out.push(h('tr', { class: 'lo-split' }, h('td', { colspan: 3, text: 'Legacy (' + (MAIN_SIZE + 1) + ' en adelante)' })));
            }
            out.push(h('tr', { class: r.hint ? 'lo-wrong' : '' },
                h('td', { text: '#' + r.rank }),
                h('td', { class: r.aredl === null ? 'fp-muted' : '', text: r.aredl === null ? '-' : '#' + r.aredl }),
                h('td', {}, r.name, r.hint ? h('div', { class: 'lo-hint', text: r.hint }) : null)));
        }
        body.replaceChildren(...out);
    };
    draw();

    const check = h('input', { type: 'checkbox', onchange: (e) => { onlyWrong = e.target.checked; draw(); } });
    check.checked = onlyWrong;

    const status = h('p', { class: 'fp-muted fp-small', role: 'status' });
    const copy = async () => {
        try {
            const res = await fetch('data-lvl/_list.json', { cache: 'no-store' });
            if (!res.ok) throw new Error('No se pudo leer data-lvl/_list.json.');
            const byFile = new Map(rows.filter((r) => r.aredl !== null).map((r) => [r.file, r.aredl]));
            const text = JSON.stringify(correctedList(await res.json(), byFile), null, 4);
            status.textContent = (await copyText(text))
                ? 'Copiado. Pégalo reemplazando todo data-lvl/_list.json, guarda y recarga la página.'
                : 'No se pudo copiar. Haz clic en la página y prueba otra vez.';
        } catch (e) {
            status.textContent = errorText(e);
        }
    };
    const copyButton = h('button', { type: 'button', class: 'btn btn--primary', text: 'Copiar orden corregido', onclick: copy });
    copyButton.disabled = wrong === 0;

    const compareButton = h('button', { type: 'button', class: 'btn btn--secondary', text: 'Comparación', onclick: () => openCompare(rows, aredl.levels) });

    content.replaceChildren(
        h('p', { class: 'fp-muted fp-small', text: levels.length + ' niveles · ' + wrong + ' mal ubicados · ' + missing + ' sin puesto en la AREDL' }),
        h('div', { class: 'lo-tools' }, h('label', {}, check, ' Ver solo mal ubicados'), button, compareButton, copyButton),
        status,
        h('table', { class: 'lo-table' },
            h('thead', {}, h('tr', {}, h('th', { text: 'frk-list' }), h('th', { text: 'aredl' }), h('th', { text: 'nombre' }))),
            body));
}