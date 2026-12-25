// FRK-EVENTS. Script clásico: se carga ANTES de main.js.
// Lee data-events/_list.json y data-events/<slug>.json.
// main.js llama a window.FrakaEvents.show(slug) cuando el hash es #events o #events/<slug>.
(function () {
    'use strict';

    var SLUG_RE = /^[a-z0-9_-]+$/i; // sin espacios, tildes ni puntos
    var cache = null;   // promesa con los eventos ya cargados
    var turn = 0;       // evita que una carga vieja pise a una ruta más nueva

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function text(value) {
        return typeof value === 'string' ? value.trim() : '';
    }

    // Solo https:// o archivos propios dentro de assets/img/events/
    function safeImage(url) {
        var u = text(url);
        if (/^https:\/\//i.test(u)) return u;
        if (u.indexOf('assets/img/events/') === 0 && u.indexOf('..') === -1) return u;
        return '';
    }

    // "foto" de cada participación: solo links a imágenes
    function safeLink(url) {
        var u = text(url);
        return /^https:\/\//i.test(u) ? u : '';
    }

    function videoId(url) {
        var id = getYouTubeVideoId(text(url)); // definida en main.js
        return /^[\w-]{11}$/.test(id) ? id : '';
    }

    function mediaOf(event) {
        return Array.isArray(event.media) ? event.media.filter(function (m) {
            return m && typeof m === 'object';
        }) : [];
    }

    function fetchJson(path) {
        return fetch(path, { cache: 'no-cache' }).then(function (res) {
            if (!res.ok) throw new Error(path + ' → HTTP ' + res.status);
            return res.json();
        });
    }

    function loadEvents() {
        if (cache) return cache;
        cache = fetchJson('data-events/_list.json').then(function (slugs) {
            if (!Array.isArray(slugs)) throw new Error('_list.json debe ser un array');
            return Promise.all(slugs.filter(function (s) {
                var ok = typeof s === 'string' && SLUG_RE.test(s);
                if (!ok) console.error('Evento omitido: nombre no válido en _list.json:', s);
                return ok;
            }).map(function (slug) {
                return fetchJson('data-events/' + slug + '.json').then(function (data) {
                    if (!data || typeof data !== 'object' || !text(data.title)) throw new Error(slug + ': falta "title"');
                    data.slug = slug;
                    return data;
                }).catch(function (err) {
                    console.error('Evento omitido:', err);
                    return null;
                });
            }));
        }).then(function (events) {
            return events.filter(Boolean).sort(function (a, b) {
                return text(b.fecha).localeCompare(text(a.fecha)); // AAAA-MM-DD: más nuevo primero
            });
        });
        cache.catch(function () { cache = null; }); // si falla, se reintenta al volver a entrar
        return cache;
    }

    // Sin new Date(): con la zona horaria se podría mostrar el día anterior
    function formatDate(value) {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(value));
        return m ? m[3] + '/' + m[2] + '/' + m[1] : text(value);
    }

    function organizers(value) {
        if (Array.isArray(value)) return value.map(text).filter(Boolean).join(', ');
        return text(value);
    }

    // Portada → miniatura del primer video → primera foto
    function coverCandidates(event) {
        var media = mediaOf(event);
        var list = [safeImage(event.portada)];
        for (var i = 0; i < media.length; i++) {
            var id = videoId(media[i].video);
            if (id) {
                list.push('https://img.youtube.com/vi/' + id + '/maxresdefault.jpg');
                list.push('https://img.youtube.com/vi/' + id + '/hqdefault.jpg');
                break;
            }
        }
        for (var j = 0; j < media.length; j++) {
            var photo = safeLink(media[j].foto);
            if (photo) { list.push(photo); break; }
        }
        return list.filter(Boolean);
    }

    function buildCover(event) {
        var cover = el('div', 'ev-card__cover');
        cover.appendChild(el('span', 'ev-card__fallback', text(event.title)));
        var sources = coverCandidates(event);
        if (!sources.length) return cover;

        var img = el('img', 'ev-card__img');
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.onerror = function () {
            if (sources.length) img.src = sources.shift();
            else img.remove(); // queda el fondo con el título (solo se oculta si algo cargó)
        };
        // Con PNG transparentes el título de fondo se vería a través: se quita al cargar
        img.onload = function () {
            var fallback = cover.querySelector('.ev-card__fallback');
            if (fallback) fallback.hidden = true;
        };
        img.src = sources.shift();
        cover.appendChild(img);
        return cover;
    }

    function buildCard(event) {
        var card = el('a', 'ev-card');
        card.href = '#events/' + event.slug;
        card.appendChild(buildCover(event));

        var body = el('div', 'ev-card__body');
        body.appendChild(el('h2', 'ev-card__title', text(event.title)));
        if (text(event.fecha)) body.appendChild(el('span', 'ev-card__date', formatDate(event.fecha)));
        var who = organizers(event.organizadores);
        if (who) body.appendChild(el('p', 'ev-card__orgs', 'Organiza: ' + who));
        card.appendChild(body);
        return card;
    }

    function renderList(root, events) {
        var hero = el('div', 'ev-hero');
        var title = el('h1', 'ev-hero__title', 'FRK-');
        title.appendChild(el('span', 'text-accent', 'EVENTS'));
        hero.appendChild(title);
        root.replaceChildren(hero);

        var visible = events.filter(function (e) { return e.oculto !== true; });
        if (!visible.length) {
            root.appendChild(el('p', 'ev-status', 'Todavía no hay eventos.'));
            return;
        }
        var grid = el('div', 'ev-grid');
        visible.forEach(function (e) { grid.appendChild(buildCard(e)); });
        root.appendChild(grid);
    }

    function buildPhoto(url, alt) {
        var box = el('div', 'ev-media__frame');
        var img = el('img', 'ev-media__photo');
        img.alt = alt;
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.onerror = function () { box.remove(); };
        img.src = url;
        box.appendChild(img);
        return box;
    }

    // Solo la miniatura; el reproductor se crea al hacer clic
    function buildVideo(id, title) {
        var box = el('div', 'ev-media__frame');
        var button = el('button', 'ev-video');
        button.type = 'button';
        button.setAttribute('aria-label', 'Reproducir ' + title);

        var thumb = el('img', 'ev-video__thumb');
        var hq = 'https://img.youtube.com/vi/' + id + '/hqdefault.jpg';
        thumb.alt = '';
        thumb.loading = 'lazy';
        thumb.onerror = function () {
            thumb.onerror = function () { thumb.remove(); };
            thumb.src = hq;
        };
        // Sin maxres, YouTube puede devolver un gris de 120px en vez de fallar
        thumb.onload = function () {
            if (thumb.naturalWidth <= 120 && thumb.src !== hq) thumb.src = hq;
        };
        thumb.src = 'https://img.youtube.com/vi/' + id + '/maxresdefault.jpg';

        button.appendChild(thumb);
        button.appendChild(el('span', 'ev-video__play'));
        button.onclick = function () {
            var frame = el('iframe', 'ev-video__iframe');
            frame.src = 'https://www.youtube.com/embed/' + id + '?autoplay=1';
            frame.title = title;
            frame.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture';
            frame.allowFullscreen = true;
            box.replaceChildren(frame);
        };
        box.appendChild(button);
        return box;
    }

    function buildEntry(item) {
        var entry = el('article', 'ev-media');
        var title = text(item.titulo);
        if (text(item.user)) entry.appendChild(el('span', 'ev-media__user', text(item.user)));
        if (title) entry.appendChild(el('h2', 'ev-media__title', title));
        if (text(item.descripcion)) entry.appendChild(el('p', 'ev-media__desc', text(item.descripcion)));

        var photo = safeLink(item.foto);
        var id = videoId(item.video);
        var label = title || text(item.user) || 'video';
        if (photo) entry.appendChild(buildPhoto(photo, label));
        if (id) entry.appendChild(buildVideo(id, label));
        return entry;
    }

    function renderDetail(root, event) {
        var page = el('div', 'ev-detail');
        var back = el('a', 'ev-back', '← Volver a eventos');
        back.href = '#events';
        page.appendChild(back);
        root.replaceChildren(page);

        if (!event) {
            page.appendChild(el('p', 'ev-status', 'Evento no encontrado.'));
            return;
        }

        page.appendChild(el('h1', 'ev-detail__title', text(event.title)));
        var meta = el('p', 'ev-detail__meta');
        if (text(event.fecha)) meta.appendChild(el('span', 'ev-card__date', formatDate(event.fecha)));
        var who = organizers(event.organizadores);
        if (who) meta.appendChild(el('span', '', 'Organiza: ' + who));
        page.appendChild(meta);
        if (text(event.descripcion)) page.appendChild(el('p', 'ev-detail__desc', text(event.descripcion)));

        mediaOf(event).forEach(function (item) { page.appendChild(buildEntry(item)); });
    }

    function show(slug) {
        var root = document.getElementById('tab-events');
        if (!root) return;
        var mine = ++turn;
        root.replaceChildren(el('p', 'ev-status', 'Cargando eventos…'));
        window.scrollTo(0, 0); // teléfono
        root.scrollTop = 0;    // PC

        loadEvents().then(function (events) {
            if (mine !== turn) return;
            // main.js pasa el slug del hash en minúsculas
            if (slug) renderDetail(root, events.find(function (e) { return e.slug.toLowerCase() === slug; }));
            else renderList(root, events);
        }).catch(function (err) {
            console.error('FRK-EVENTS:', err);
            if (mine === turn) root.replaceChildren(el('p', 'ev-status', 'No se pudieron cargar los eventos.'));
        });
    }

    // Al salir del apartado se vacía la sección para que ningún video siga sonando
    window.addEventListener('hashchange', function () {
        var route = window.location.hash.replace(/^#\/*/, '').split('/')[0].toLowerCase();
        var root = document.getElementById('tab-events');
        if (route !== 'events' && root) {
            turn++;
            root.replaceChildren();
        }
    });

    window.FrakaEvents = { show: show };
})();