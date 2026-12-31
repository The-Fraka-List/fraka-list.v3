// Panel de Mods · pestaña "Orden de lista": compara el puesto de la Fraka List con el de la AREDL.
// Solo lee datos (niveles ya cargados por main.js + API pública de la AREDL). No guarda ni modifica nada.
import { h, errorText } from './fp-ui.js';
import { copyText } from './records.js';

const AREDL_URL = 'https://api.aredl.net/v2/api/aredl/levels';
const MAIN_SIZE = 150; // del 151 en adelante es Legacy
let cache = null; // Map(ID del nivel -> puesto AREDL); dura hasta recargar la página

async function aredlPositions() {
    if (cache) return cache;
    const res = await fetch(AREDL_URL, { cache: 'reload' }); // sin copia vieja al actualizar
    if (!res.ok) throw new Error('La AREDL respondió con error ' + res.status + '.');
    const map = new Map();
    for (const lvl of await res.json()) {
        const id = String(lvl.level_id);
        // Los niveles 2 player comparten ID con la versión solo: manda la versión solo.
        if (!map.has(id) || !lvl.two_player) map.set(id, lvl.position ?? null);
    }
    cache = map;
    return map;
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

    let positions;
    try {
        positions = await aredlPositions();
    } catch (e) {
        if (!stillCurrent()) return;
        const message = e instanceof TypeError ? 'No se pudo conectar con la AREDL. Prueba de nuevo en un momento.' : errorText(e);
        content.replaceChildren(h('div', { class: 'fp-error', text: message }), button);
        return;
    }
    if (!stillCurrent()) return;

    const rows = analyze([...levels].sort((a, b) => a.rank - b.rank)
        .map((lvl) => ({ rank: lvl.rank, name: lvl.name,
            file: String(lvl._file || '').replace(/^data-lvl\//, '').replace(/\.json$/, ''), aredl: positions.get(String(lvl.id)) ?? null })));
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

    content.replaceChildren(
        h('p', { class: 'fp-muted fp-small', text: levels.length + ' niveles · ' + wrong + ' mal ubicados · ' + missing + ' sin puesto en la AREDL' }),
        h('div', { class: 'lo-tools' }, h('label', {}, check, ' Ver solo mal ubicados'), button, copyButton),
        status,
        h('table', { class: 'lo-table' },
            h('thead', {}, h('tr', {}, h('th', { text: 'frk-list' }), h('th', { text: 'aredl' }), h('th', { text: 'nombre' }))),
            body));
}