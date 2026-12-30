// FRK Plus: personalización manual de jugadores.
//   frk_plus.json            → { lista: "List" | "Rising", user, etiquetas[], degradado: ["#hex", "#hex"], opacidad }
//                              opacidad: fuerza del degradado, de 0 a 35 (si falta, 15; con 0 no hay placa).
//   frk_plus_etiquetas.json  → { "Nombre de etiqueta": "#color" }  (sin color: estilo del badge BETA)
// Si un archivo falta o tiene un error de formato, la página sigue funcionando sin él.
(function () {
    'use strict';

    var entradas = [];
    var colores = new Map();
    var HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

    function texto(v) {
        return typeof v === 'string' ? v.trim() : '';
    }

    function escape(v) {
        return v.replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    // Misma unificación que la leaderboard: alias y nombre de record apuntan al mismo jugador.
    function clave(nombre) {
        var id = window.FrakaProfiles ? window.FrakaProfiles.identify(nombre) : null;
        return (id ? id.key : texto(nombre)).toLowerCase();
    }

    var OPACIDAD_DEFECTO = 15;
    var OPACIDAD_MAX = 35; // por encima el texto de la fila deja de leerse

    function entradasDe(nombre, lista) {
        var buscada = clave(nombre);
        var l = lista === 'rising' ? 'rising' : 'list';
        return entradas.filter(function (e) {
            return texto(e.lista).toLowerCase() === l && texto(e.user) && clave(e.user) === buscada;
        });
    }

    // Clase y variables CSS de la placa; null si el jugador no tiene un degradado válido.
    function placa(nombre, lista) {
        var e = entradasDe(nombre, lista).find(function (x) {
            return Array.isArray(x.degradado) && x.degradado.length === 2 &&
                x.degradado.every(function (c) { return HEX.test(texto(c)); });
        });
        if (!e) return null;
        var o = e.opacidad === undefined || e.opacidad === '' ? NaN : Number(e.opacidad);
        o = Number.isFinite(o) ? Math.min(OPACIDAD_MAX, Math.max(0, o)) : OPACIDAD_DEFECTO;
        if (o === 0) return null;
        return {
            clase: 'frk-placa',
            estilo: '--frk-a:' + texto(e.degradado[0]) + ';--frk-b:' + texto(e.degradado[1]) + ';--frk-op:' + o + '%;',
        };
    }

    function etiquetas(nombre, lista) {
        var salida = [];
        var vistas = new Set();
        entradasDe(nombre, lista).forEach(function (e) {
            (Array.isArray(e.etiquetas) ? e.etiquetas : []).forEach(function (t) {
                var n = texto(t);
                if (!n || vistas.has(n.toLowerCase())) return;
                vistas.add(n.toLowerCase());
                salida.push(n);
            });
        });
        return salida;
    }

    // soloPrimera: en la leaderboard se muestra únicamente la primera etiqueta.
    function html(nombre, lista, soloPrimera) {
        var tags = etiquetas(nombre, lista);
        if (soloPrimera) tags = tags.slice(0, 1);
        if (!tags.length) return '';
        var chips = tags.map(function (t) {
            var color = colores.get(t.toLowerCase());
            var estilo = color ? ' style="--frk-tag:' + color + '"' : '';
            return '<span class="frk-tag' + (color ? ' frk-tag--color' : '') + '"' + estilo + '>' + escape(t) + '</span>';
        }).join('');
        return '<span class="frk-tags">' + chips + '</span>';
    }

    function cargar(archivo) {
        return fetch(archivo, { cache: 'no-cache' })
            .then(function (res) {
                if (!res.ok) throw new Error('HTTP ' + res.status);
                return res.json();
            })
            .catch(function (err) {
                console.warn('FRK Plus: no se pudo leer ' + archivo, err);
                return null;
            });
    }

    var ready = Promise.all([cargar('frk_plus.json'), cargar('frk_plus_etiquetas.json')]).then(function (res) {
        if (Array.isArray(res[0])) entradas = res[0].filter(function (e) { return e && typeof e === 'object'; });
        Object.keys(res[1] || {}).forEach(function (n) {
            var c = texto(res[1][n]);
            if (HEX.test(c)) colores.set(n.trim().toLowerCase(), c);
        });
    });

    window.FrkPlus = { ready: ready, etiquetas: etiquetas, html: html, placa: placa };
})();
