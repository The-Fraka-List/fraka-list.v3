// Bugs de niveles: pantalla propia en #bugs, solo para Mods. Módulo ES.
// main.js detecta los errores y los deja en window.frakaBugs; aquí solo se muestran.
import { h } from './fp-ui.js';
import { copyText } from './records.js';

let authAnswered = false;
let sessionTimer = null;

function isMod() {
    const acc = window.frakaAuth && window.frakaAuth.getAccount();
    return !!acc && acc.role === 'mod';
}

function onBugsRoute() {
    return window.location.hash.replace(/^#\/*/, '').split('/')[0].toLowerCase() === 'bugs';
}

function page(...children) {
    return h('div', { class: 'fp-page bug-page' },
        h('div', { class: 'ev-hero' }, h('h1', { class: 'ev-hero__title', text: 'FRK-' }, h('span', { class: 'text-accent', text: 'BUGS' }))),
        ...children);
}

function status(text) {
    return h('p', { class: 'fp-muted fp-page__status', text });
}

// Líneas que cambian entre las dos versiones, con un poco de contexto.
function changedLines(before, after) {
    const a = before.replace(/\r/g, '').split('\n');
    const b = after.replace(/\r/g, '').split('\n');
    let start = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    let endA = a.length;
    let endB = b.length;
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
    const from = Math.max(0, start - 2);
    const view = (lines, end) => {
        const to = Math.min(lines.length, end + 2, from + 30);
        const rows = lines.slice(from, to).map((text, k) => h('div', {
            class: from + k >= start && from + k < end ? 'bug-diff__line bug-diff__line--changed' : 'bug-diff__line',
            text: `${String(from + k + 1).padStart(3)}  ${text}`
        }));
        if (to < end) rows.push(h('div', { class: 'bug-diff__line', text: '     …' }));
        return rows;
    };
    return [view(a, endA), view(b, endB)];
}

function column(kind, title, lines, button) {
    return h('div', { class: 'bug-diff__col bug-diff__col--' + kind },
        h('div', { class: 'bug-diff__head' }, h('span', { text: title }), button),
        h('pre', { class: 'bug-diff__code' }, ...lines));
}

function comparison(bug) {
    if (bug.sinFix) return null;
    const fix = window.frakaBugTools.fix(bug);
    if (!fix) return h('p', { class: 'bug-tab__item-reason', text: 'No se puede corregir solo sin riesgo de perder datos: arréglalo a mano.' });

    const button = h('button', { type: 'button', class: 'btn btn--primary bug-diff__copy', text: 'Copiar archivo completo' });
    button.addEventListener('click', async () => {
        button.textContent = (await copyText(fix.after)) ? '¡Copiado!' : 'No se pudo copiar';
        setTimeout(() => { button.textContent = 'Copiar archivo completo'; }, 2000);
    });
    const [bad, good] = fix.before
        ? changedLines(fix.before, fix.after)
        : [[h('div', { class: 'bug-diff__line', text: 'El archivo no existe o está vacío.' })], changedLines('', fix.after)[1]];

    return h('div', null,
        h('div', { class: 'bug-diff' }, column('bad', 'Mal hecho', bad), column('good', 'Bien hecho', good, button)),
        ...fix.notes.map((note) => h('p', { class: 'bug-tab__item-reason', text: '• ' + note })));
}

function bugList(bugs) {
    if (!bugs) return status('Revisando niveles…');
    if (bugs.length === 0) return status('No hay bugs en los niveles.');
    return h('ul', { class: 'bug-tab__list' }, ...bugs.map((b) => h('li', { class: 'bug-tab__item' },
        h('div', { class: 'bug-tab__item-file', text: b.file }),
        h('div', { class: 'bug-tab__item-title', text: b.title + (b.line ? ` · línea ${b.line}, columna ${b.column}` : '') }),
        h('div', { class: 'bug-tab__item-reason', text: b.reason }),
        comparison(b))));
}

function sync() {
    const mod = isMod();
    const bugs = window.frakaBugs;
    const tab = document.getElementById('bug-tab');
    if (tab) tab.classList.toggle('has-bugs', mod && !!bugs && bugs.length > 0);

    const root = document.getElementById('tab-bugs');
    if (!root) return;
    clearTimeout(sessionTimer);
    if (!onBugsRoute()) { root.replaceChildren(); return; }

    if (mod) {
        const back = h('button', { type: 'button', class: 'btn btn--secondary bug-page__back', text: '← Volver a la lista', onclick: () => { window.location.hash = 'list'; } });
        root.replaceChildren(page(back, bugList(bugs)));
        window.scrollTo(0, 0);
        return;
    }
    const denied = 'Este apartado es solo para Mods. Inicia sesión con una cuenta Mod.';
    if ((window.frakaAuth && window.frakaAuth.getAccount()) || authAnswered) { root.replaceChildren(page(status(denied))); return; }
    root.replaceChildren(page(status('Comprobando tu sesión…')));
    sessionTimer = setTimeout(() => root.replaceChildren(page(status(denied))), 8000);
}

window.addEventListener('hashchange', sync);
window.addEventListener('fraka-bugs-change', sync);
window.addEventListener('fraka-auth-change', () => { authAnswered = true; sync(); });
sync();
