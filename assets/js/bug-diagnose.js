// Explica qué está mal en un archivo de nivel y arma el archivo COMPLETO corregido.
// Script clásico: se carga antes de main.js.
(function () {
    // Estructura de un nivel que funciona (en este orden).
    const LEVEL_KEYS = ['id', 'name', 'author', 'creators', 'verifier', 'verification', 'percentToQualify', 'password', 'records'];
    const RECORD_KEYS = ['user', 'link', 'percent', 'hz'];
    const PENDING = 'COMPLETAR'; // marca los datos que la página no puede adivinar
    const OPEN = { '}': '{', ']': '[' };
    const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

    // Recorre el texto y devuelve el primer error: { message, at, showAt, fixes }.
    // "fixes" son arreglos posibles, cada uno { at, len, ins }.
    function scan(text) {
        let i = 0;
        let duplicated = false; // campos repetidos: suele significar que dos records quedaron pegados
        const nl = text.includes('\r\n') ? '\r\n' : '\n';

        const edit = (at, len, ins) => ({ at, len, ins });
        function fail(message, at = i, fixes = [], showAt = at) {
            throw { message, at, showAt, fixes };
        }
        const lineOf = (at) => text.slice(0, at).split('\n').length;
        const indentOf = (at) => /^[ \t]*/.exec(text.slice(text.lastIndexOf('\n', at - 1) + 1))[0];
        const peek = (from) => { let j = from; while (j < text.length && ' \t\r\n'.includes(text[j])) j++; return j; };
        const isField = (at) => /^"(\\.|[^"\\\r\n])*"[ \t\r\n]*:/.test(text.slice(at));

        // Dónde y cómo escribir el cierre que falta. "end" = final del último valor.
        function closer(end, close, openAt, next, suffix = '') {
            if (next !== undefined && text.slice(end, next).includes('\n')) {
                if (text[next] === ',') return edit(next, 0, close);
            }
            if (!text.slice(openAt, end).includes('\n')) return edit(end, 0, close + suffix);
            const blank = /^\r?\n[ \t]*(?=\r?\n|$)/.exec(text.slice(end));
            return edit(end, blank ? blank[0].length : 0, nl + indentOf(openAt) + close + suffix);
        }
        function missingClose(close, openAt, key, fix) {
            const what = key ? ` "${key}"` : '';
            const kind = close === ']' ? 'la lista' : 'el bloque';
            fail(`Falta cerrar con "${close}" ${kind}${what} que se abre en la línea ${lineOf(openAt)}.`, fix.at, [fix], openAt);
        }

        function skip() {
            while (i < text.length && ' \t\r\n'.includes(text[i])) i++;
            const comment = /^(\/\/[^\r\n]*|\/\*[\s\S]*?\*\/)/.exec(text.slice(i));
            if (comment) fail('Hay un comentario: los archivos JSON no los permiten.', i, [edit(i, comment[0].length, '')]);
        }
        function badQuotes(message) {
            const m = /^(['“”])([^'“”"\r\n]*)['“”]/.exec(text.slice(i));
            fail(message, i, m ? [edit(i, m[0].length, `"${m[2]}"`)] : []);
        }
        function string() {
            const start = i++;
            while (i < text.length && text[i] !== '"') {
                if (text[i] === '\n' || text[i] === '\r') break;
                if (text[i] === '\\') {
                    if (!/^\\(["\\/bfnrt]|u[0-9a-fA-F]{4})/.test(text.slice(i, i + 6))) fail('Hay una barra invertida "\\" que no se puede usar así.', i, [edit(i, 0, '\\')]);
                    i++;
                } else if (text[i] < ' ') {
                    fail('Hay una tabulación u otro carácter invisible dentro de un texto.', i, [edit(i, 1, ' ')]);
                }
                i++;
            }
            if (text[i] !== '"') {
                const rest = /^[^\r\n]*/.exec(text.slice(start))[0].replace(/[\s,\]\}]+$/, '');
                fail('Falta cerrar las comillas de un texto.', start, [edit(start + rest.length, 0, '"')]);
            }
            i++;
        }
        // Devuelve el tipo del valor leído.
        function value(key, parent) {
            skip();
            const c = text[i];
            if (c === '{') { block('}', key, parent); return 'object'; }
            if (c === '[') { block(']', key, parent); return 'list'; }
            if (c === '"') { string(); return 'string'; }
            if (c === "'" || c === '“' || c === '”') badQuotes('Los textos van con comillas dobles rectas (").');
            const word = /^(-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?|true|false|null)(?![\w."])/.exec(text.slice(i));
            if (word) { i += word[0].length; return 'plain'; }
            if (c === undefined) fail('El archivo termina antes de tiempo: falta un valor.');
            if (c === ',' || c === '}' || c === ']') fail('Falta un valor antes de "' + c + '".');
            // Falta solo la comilla que abre (el texto puede llevar comas)
            const opened = /^[^"\r\n]*"(?=[ \t]*[,\]\}\r\n])/.exec(text.slice(i));
            if (opened) fail('Falta la comilla que abre un texto.', i, [edit(i, 0, '"')]);
            const raw = /^[^,\]\}\r\n]*/.exec(text.slice(i))[0].trimEnd();
            const bare = raw.replace(/"$/, '');
            fail('Valor mal escrito: si es un texto, le faltan las comillas.', i,
                bare.includes('"') ? [] : [edit(i, raw.length, `"${bare}"`)]);
        }
        function fieldName() {
            const rest = text.slice(i);
            let m = /^"([A-Za-z]+)(?=[ \t]*:)/.exec(rest);
            if (m) fail('Falta cerrar las comillas del nombre del campo.', i, [edit(i + m[0].length, 0, '"')]);
            m = /^([A-Za-z]+)("?)(?=[ \t]*:)/.exec(rest);
            if (m) fail('Al nombre del campo le faltan las comillas.', i, [edit(i, m[0].length, `"${m[1]}"`)]);
            if (text[i] === "'" || text[i] === '“' || text[i] === '”') badQuotes('Los nombres de campo van con comillas dobles rectas (").');
            if (text[i] !== '"') fail('Se esperaba un nombre de campo entre comillas dobles.');
            const start = i;
            string();
            return text.slice(start + 1, i - 1);
        }
        // Objeto { "campo": valor } o lista [ valor ]
        function block(close, key, parent) {
            const openAt = i++;
            const isList = close === ']';
            const inList = parent === ']';
            const seen = new Set();
            let end = i;       // final del último valor
            let comma = null;  // coma leída justo antes
            let last = null;   // último campo: { key, type, at }
            for (;;) {
                skip();
                const c = text[i];
                if (c === close) {
                    if (comma !== null) fail('Sobra una coma: después del último elemento no va ",".', comma, [edit(comma, 1, '')]);
                    i++;
                    return;
                }
                if (c === undefined) missingClose(close, openAt, key, closer(end, close, openAt));
                if (c === ',') fail('Sobra una coma.', i, [edit(i, 1, '')]);

                if (isList) {
                    // Un "campo": dentro de una lista delata que falta un "{" o un "]"
                    if (c === '"' && isField(i)) {
                        if (key === 'records') fail('Falta abrir con "{" un record.', i, [edit(i, 0, '{' + nl + indentOf(i))]);
                        missingClose(']', openAt, key, edit(end, 0, comma === null ? '],' : ']'));
                    }
                    value(null, close);
                } else {
                    if (inList && (c === '{' || c === ']') && comma !== null) {
                        missingClose('}', openAt, null, closer(end, '}', openAt, comma));
                    }
                    if (c === '{' && last && last.key === 'records') fail('Falta abrir con "[" la lista "records".', last.at, [edit(last.at, 0, '[')]);
                    if (!inList && last && last.type !== 'list' && /^"[^"\r\n]*"[ \t\r\n]*[,\]]/.test(text.slice(i))) {
                        fail(`Falta abrir con "[" la lista "${last.key}".`, last.at, [edit(last.at, 0, '[')]);
                    }
                    const name = fieldName();
                    if (seen.has(name)) duplicated = true;
                    seen.add(name);
                    skip();
                    if (text[i] !== ':') fail('Faltan los dos puntos ":" después de "' + name + '".', i, [edit(text.lastIndexOf('"', i - 1) + 1, 0, ':')]);
                    i++;
                    skip();
                    const at = i;
                    last = { key: name, at, type: value(name, close) };
                }
                end = i;
                comma = null;
                skip();
                const n = text[i];
                if (n === close) { i++; return; }
                if (n === ',') { comma = i++; continue; }
                if (n === undefined) missingClose(close, openAt, key, closer(end, close, openAt));
                if (n === '}' || n === ']') {
                    const drop = edit(i, 1, '');
                    if (!isList && !inList && last.type !== 'list' && n === ']') {
                        fail(`Falta abrir con "[" la lista "${last.key}".`, last.at, [edit(last.at, 0, '['), drop]);
                    }
                    const add = closer(end, close, openAt, i);
                    const what = key ? ` "${key}"` : '';
                    fail(`Falta cerrar con "${close}" lo que se abre en la línea ${lineOf(openAt)}${what}, o sobra un "${n}".`, add.at, [add, drop], openAt);
                }
                if (!isList && inList && (n === '{' || n === '[')) missingClose('}', openAt, null, closer(end, '}', openAt, undefined, ','));
                if (isList && n === '"' && isField(i)) {
                    if (key !== 'records') missingClose(']', openAt, key, edit(end, 0, '],'));
                }
                if (n === ':' && !isList) fail('Sobran los dos puntos ":".', i, [edit(i, 1, '')]);
                fail('Falta una coma "," al final de esta línea o entre dos valores.', end, [edit(end, 0, ',')]);
            }
        }

        try {
            skip();
            if (i >= text.length) fail('El archivo está vacío.');
            if (text[i] === '<') fail('El archivo contiene HTML en lugar de los datos del nivel.');
            if (text[i] === '"' && isField(i)) fail(`Falta abrir con "{" al principio del archivo.`, i, [edit(i, 0, '{' + nl)]);
            value(null, null);
            skip();
            if (i < text.length) {
                // Solo se borra si lo que sobra son cierres; nunca datos.
                const extra = /^[\s\]\},]+$/.test(text.slice(i)) ? [edit(i, text.length - i, '')] : [];
                fail('Sobra contenido después del final del nivel (puede ser una llave de más).', i, extra);
            }
        } catch (e) {
            if (typeof e.at !== 'number') throw e;
            return { error: e, duplicated };
        }
        return { error: null, duplicated };
    }

    // ¿El resultado tiene la forma de un nivel? Evita ofrecer un arreglo que mezcle o pierda datos.
    const isText = (v) => typeof v === 'string';
    const isNumber = (v) => typeof v === 'number';
    const isLink = (v) => isText(v) && /^(https?:\/\/\S+)?$/.test(v);
    const LEVEL_RULES = {
        id: isNumber, name: isText, author: isText, verifier: isText, verification: isLink, percentToQualify: isText,
        password: (v) => isText(v) || isNumber(v),
        creators: (v) => isText(v) || (Array.isArray(v) && v.every(isText)),
        records: (v) => Array.isArray(v) && v.every((r) => follows(r, RECORD_RULES))
    };
    const RECORD_RULES = { user: isText, link: isLink, percent: isNumber, hz: isNumber };
    function follows(data, rules) {
        return isObject(data) && Object.entries(data).every(([k, v]) => Object.hasOwn(rules, k) && rules[k](v));
    }
    const looksLikeLevel = (d) => follows(d, LEVEL_RULES);

    // Prueba arreglos uno tras otro hasta que el archivo queda bien.
    function repair(text) {
        let budget = 200;
        function attempt(current, depth) {
            const { error, duplicated } = scan(current);
            if (!error) {
                try {
                    return !duplicated && looksLikeLevel(JSON.parse(current)) ? current : null;
                } catch (_) {
                    return null;
                }
            }
            if (depth >= 8) return null;
            for (const f of error.fixes) {
                if (--budget < 0) return null;
                const result = attempt(current.slice(0, f.at) + f.ins + current.slice(f.at + f.len), depth + 1);
                if (result !== null) return result;
            }
            return null;
        }
        return attempt(text, 0);
    }

    function diagnose(text) {
        const { error } = scan(text);
        if (!error) return null;
        const before = text.slice(0, error.showAt).split('\n');
        const line = before.length;
        return {
            message: error.message,
            line,
            column: before[line - 1].length + 1,
            source: (text.split('\n')[line - 1] || '').replace(/\r$/, '')
        };
    }

    // Escribe un nivel con el mismo formato que usan los archivos de la lista.
    function format(level) {
        const j = JSON.stringify;
        const inline = (v) => Array.isArray(v) && v.every((x) => x === null || typeof x !== 'object')
            ? '[' + v.map((x) => j(x)).join(', ') + ']'
            : null;
        const write = (v, pad) => {
            const flat = inline(v);
            if (flat) return flat;
            if (v === null || typeof v !== 'object') return j(v);
            const deeper = pad + '    ';
            const items = Array.isArray(v)
                ? v.map((x) => deeper + write(x, deeper))
                : Object.entries(v).map(([k, x]) => `${deeper}${j(k)}: ${write(x, deeper)}`);
            const [a, b] = Array.isArray(v) ? ['[', ']'] : ['{', '}'];
            return items.length ? `${a}\n${items.join(',\n')}\n${pad}${b}` : a + b;
        };
        return write(level, '') + '\n';
    }

    const pendingRecord = () => ({ user: PENDING, link: PENDING, percent: 100, hz: 60 });
    const nameFromFile = (file) => file.split('/').pop().replace(/\.json$/i, '').replace(/_/g, ' ').trim();

    // Arregla los datos de un nivel bien escrito (o crea la plantilla si no hay archivo).
    function completeLevel(data, file, duplicatedId) {
        const notes = [];
        const d = { ...data };
        if (!d.name) { d.name = nameFromFile(file); notes.push('El nombre se sacó del nombre del archivo: revísalo.'); }
        if (!d.id || duplicatedId) {
            d.id = 0;
            if (duplicatedId) notes.push('Pégalo solo en el nivel que tiene la ID equivocada; el otro déjalo como está.');
            notes.push('Cambia el 0 de "id" por la ID real del nivel.');
        }
        if (d.records !== undefined && !Array.isArray(d.records)) {
            if (isObject(d.records) && d.records.user) d.records = [d.records];
            else if (isObject(d.records) && !Object.keys(d.records).length) d.records = [];
            else return null;
        }
        const records = (d.records || []).filter(isObject);
        if (records.length < (d.records || []).length) notes.push('Se quitaron entradas de "records" que no eran records.');
        d.records = records.length ? records : [pendingRecord()];
        if (!records.length) notes.push(`Cambia cada "${PENDING}" por el jugador y su video, y revisa "percent" y "hz".`);

        const ordered = {};
        for (const k of LEVEL_KEYS) {
            if (k in d) ordered[k] = d[k];
            else if (!Object.keys(data).length) ordered[k] = k === 'creators' ? [PENDING] : k === 'percentToQualify' ? '100' : k === 'password' ? 'Free To Copy' : PENDING;
        }
        if (!Object.keys(data).length) notes.push(`Es una plantilla: completa todo lo que diga "${PENDING}".`);
        return { text: format({ ...ordered, ...d }), notes };
    }

    // bug: { raw, file, duplicatedId }. Devuelve { before, after, notes } o null si no es seguro arreglarlo.
    // "after" es el archivo completo.
    function fix({ raw, file, duplicatedId }) {
        if (raw === null || !raw.trim()) {
            const made = completeLevel({}, file, false);
            return { before: '', after: made.text, notes: made.notes };
        }
        let data;
        try {
            data = JSON.parse(raw);
        } catch (_) {
            const after = repair(raw);
            return after === null ? null : { before: raw, after, notes: ['Revisa las líneas resaltadas antes de pegar.'] };
        }
        if (!isObject(data)) return null;
        const made = completeLevel(data, file, duplicatedId);
        return made && { before: format(data), after: made.text, notes: made.notes };
    }

    window.frakaBugTools = { diagnose, fix, PENDING };
})();
