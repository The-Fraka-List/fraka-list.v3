// Anuncia en Discord los niveles y records nuevos comparando dos commits.
// Lo ejecuta .github/workflows/anuncios.yml. No necesita instalar nada.
const { execFileSync } = require('child_process');

const WEB = 'https://the-fraka-list.github.io/fraka-list.v3/';
const LISTAS = [
    { carpeta: 'data-lvl', nombre: 'List' },
    { carpeta: 'data-rising', nombre: 'Rising' },
];
// Emotes del server (opcional). Formato: '<:nombre:123456789>' o, si es animado, '<a:nombre:123456789>'.
// Se deja '' para no poner nada.
const EMOTES = {
    nivelNuevo: '<:emoji_15:1495689632640270376>',
    record: '<:emoji_23:1503536996562370722>',
    progreso: '<:emoji_8:1495688155297480834>',
    resumen: '<:emoji_9:1495688217272385536>',
    prueba: '',
};
// Opcional: usuario de GitHub -> nombre que se muestra. Si no está, sale el de GitHub.
const NOMBRES = {
    IhankyI: 'Hank',
};
const con = (emote, texto) => (emote ? `${emote} ${texto}` : texto);
const MAX_AVISOS = 10; // más que esto en un solo push = carga masiva, se resume

const { BEFORE, AFTER = 'HEAD', DISCORD_WEBHOOK_URL, DRY_RUN, PRUEBA, ACTOR } = process.env;

function git(...args) {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 20e6 });
}

// undefined = el archivo no existe; null = existe pero el JSON está roto
function leer(commit, ruta) {
    let texto;
    try { texto = git('show', `${commit}:${ruta}`); } catch { return undefined; }
    try { return JSON.parse(texto.replace(/^\uFEFF/, '')); } catch { return null; }
}

const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, '');
const limpio = (s) => String(s ?? '').trim().replace(/([\\*_~`|>\[\]])/g, '\\$1').slice(0, 60);

function cargar(commit, carpeta) {
    const indice = leer(commit, `${carpeta}/_list.json`);
    if (!Array.isArray(indice)) return null;
    const ocultos = (leer(commit, '_lvl_baneos.json') || []).map((n) => n.trim());
    const niveles = [];
    const rotos = new Set();
    let posicion = 0; // igual que la web: los niveles baneados no ocupan puesto
    for (const archivo of indice) {
        const visible = !ocultos.includes(archivo.trim());
        if (visible) posicion++;
        const data = leer(commit, `${carpeta}/${archivo}.json`);
        if (data === null) rotos.add(archivo);
        if (!data) continue;
        niveles.push({
            archivo,
            clave: `${norm(data.name || archivo)}|${data.id ?? ''}`,
            nombre: data.name || archivo,
            posicion: visible ? posicion : null,
            records: Array.isArray(data.records) ? data.records : [],
        });
    }
    return { niveles, rotos };
}

const mismoRecord = (a, b) =>
    Number(a.percent) === Number(b.percent) &&
    (norm(a.user) === norm(b.user) || (!!a.link && a.link === b.link));

function buscarNovedades() {
    const baneados = new Set((leer(AFTER, '_baneos.json') || []));
    const avisos = [];
    for (const lista of LISTAS) {
        const antes = cargar(BEFORE, lista.carpeta);
        const ahora = cargar(AFTER, lista.carpeta);
        if (!antes || !ahora) {
            console.log(`Aviso: no se pudo leer ${lista.carpeta}/_list.json, se omite.`);
            continue;
        }
        const previos = new Map(antes.niveles.map((n) => [n.clave, n]));
        for (const nivel of ahora.niveles) {
            if (nivel.posicion === null) continue;
            const viejo = previos.get(nivel.clave);
            // Si el archivo estaba roto antes, arreglarlo no cuenta como novedad
            if (!viejo && antes.rotos.has(nivel.archivo)) continue;
            const donde = `**${limpio(nivel.nombre)}** (top ${nivel.posicion} de ${lista.nombre})`;
            if (!viejo) avisos.push(con(EMOTES.nivelNuevo, `Nivel nuevo: ${donde}`));
            for (const r of nivel.records) {
                if (!r.user || baneados.has(r.user)) continue;
                if (viejo && viejo.records.some((v) => mismoRecord(v, r))) continue;
                const hecho = Number(r.percent) === 100 ? 'se pasó' : `llegó al ${Number(r.percent)}% en`;
                const video = /^https:\/\/[^\s<>]+$/.test(r.link || '') ? ` · [video](<${r.link}>)` : '';
                const emote = Number(r.percent) === 100 ? EMOTES.record : EMOTES.progreso;
                avisos.push(con(emote, `**${limpio(r.user)}** ${hecho} ${donde}${video}`));
            }
        }
    }
    return avisos;
}

async function enviar(content) {
    if (DRY_RUN) return console.log(content);
    if (!DISCORD_WEBHOOK_URL) throw new Error('Falta el secreto DISCORD_WEBHOOK_URL.');
    const res = await fetch(DISCORD_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // parse: [] evita que un nombre como "@everyone" mencione a todo el server
        body: JSON.stringify({ content: content.slice(0, 2000), allowed_mentions: { parse: [] } }),
    });
    if (!res.ok) throw new Error(`Discord respondió ${res.status}: ${await res.text()}`);
}

// "-#" es el texto chico de Discord
const firma = () => (ACTOR ? `-# subido por **${limpio(NOMBRES[ACTOR] || ACTOR)}**` : '');

async function main() {
    if (PRUEBA) return enviar(con(EMOTES.prueba, 'Prueba: los avisos de la Fraka List funcionan.'));
    try { git('cat-file', '-e', `${BEFORE}^{commit}`); }
    catch { return console.log('No hay commit anterior para comparar.'); }

    const avisos = buscarNovedades();
    if (!avisos.length) return console.log('Sin novedades.');
    if (avisos.length > MAX_AVISOS) {
        return enviar(con(EMOTES.resumen, `La lista se actualizó con ${avisos.length} novedades: <${WEB}>`) + `\n${firma()}`);
    }
    // Discord corta en 2000 caracteres: se reparte en varios mensajes si hace falta
    let mensaje = '';
    for (const linea of avisos) {
        if (mensaje.length + linea.length > 1900) { await enviar(mensaje); mensaje = ''; }
        mensaje += linea + '\n';
    }
    await enviar(mensaje + firma());
}

main().catch((e) => { console.error(e.message); process.exit(1); });
