// FRK-GACHA · etapa 2: catálogo de cartas, dibujo de una carta y vista previa.
// Los puestos salen de globalLevels / globalRisingLevels (main.js), así respetan los niveles baneados.
(function () {
    const SPECIAL = { iconic: 'Iconic', jugador: 'Jugador' };
    const PIPS = { comun: 1, pococomun: 2, epica: 3, legendaria: 4, mitica: 5, megarara: 6, iconic: 7, jugador: 7 };
    const VARIANTS = { normal: 'Normal', holo: 'Holo', rota: 'Rota' };
    const filters = { tier: 'all', variant: 'normal' };
    let catalogPromise = null;

    const el = (tag, cls, text) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text !== undefined) n.textContent = text;
        return n;
    };

    async function getJson(path) {
        const res = await fetch(path, { cache: 'no-cache' });
        if (!res.ok) throw new Error(path + ' → ' + res.status);
        return res.json();
    }

    // main.js llena las listas de forma asíncrona
    function waitForLevels(tries = 60) {
        return new Promise((resolve, reject) => {
            (function check() {
                if (globalLevels.length && globalRisingLevels.length) return resolve();
                if (--tries <= 0) return reject(new Error('Las listas no cargaron'));
                setTimeout(check, 250);
            })();
        });
    }

    function tierFor(config, list, rank) {
        return config.tiers.find((t) => t.lista === list && rank >= t.desde && (t.hasta === null || rank <= t.hasta));
    }

    function videoThumbs(level) {
        const links = [level.verification, ...(level.records || []).map((r) => r.link)];
        const ids = links.map((l) => getYouTubeVideoId(l)).filter(Boolean);
        return [...new Set(ids)].map((id) => `https://img.youtube.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`);
    }

    async function buildCatalog() {
        const [config, special] = await Promise.all([
            getJson('data-cards/config.json'), getJson('data-cards/especiales.json'), waitForLevels(),
        ]);
        const cards = [];
        const tierNames = { ...SPECIAL };
        config.tiers.forEach((t) => { tierNames[t.id] = t.nombre; });

        [['main', globalLevels], ['rising', globalRisingLevels]].forEach(([list, levels]) => {
            levels.forEach((level) => {
                const tier = tierFor(config, list, level.rank);
                if (!tier) return;
                cards.push({
                    key: `${list}:${level.id}`, list, rank: level.rank, tier: tier.id, tierName: tier.nombre,
                    name: level.name, by: level.author || '', media: videoThumbs(level),
                });
            });
        });
        Object.keys(SPECIAL).forEach((type) => {
            (special[type] || []).forEach((c) => {
                cards.push({
                    key: `${type}:${c.id}`, list: type, rank: null, tier: type, tierName: SPECIAL[type],
                    name: c.nombre, by: c.autor || '', media: c.imagen ? ['data-cards/' + c.imagen] : [],
                });
            });
        });
        return { config, cards, tierNames };
    }

    function loadCatalog() {
        if (!catalogPromise) {
            catalogPromise = buildCatalog().catch((e) => { catalogPromise = null; throw e; });
        }
        return catalogPromise;
    }

    function media(src, fallbacks, cls) {
        if (/\.(mp4|webm)$/i.test(src)) {
            const v = el('video', cls);
            v.src = src; v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true;
            return v;
        }
        const img = el('img', cls);
        const rest = fallbacks.slice();
        img.alt = '';
        img.loading = 'lazy';
        img.addEventListener('error', () => { if (rest.length) img.src = rest.shift(); else img.remove(); });
        img.src = src;
        return img;
    }

    // Dibuja una carta. variant: 'normal' | 'holo' | 'rota'
    function renderCard(card, variant = 'normal') {
        const root = el('article', `frk-card frk-card--${card.tier} frk-card--v-${variant}`);
        const inner = el('div', 'frk-card__inner');

        const spine = el('div', 'frk-card__spine');
        const where = { main: 'FRAKA LIST', rising: 'RISING', iconic: 'FRAKA', jugador: 'FRAKA' }[card.list];
        spine.append(el('span', 'frk-card__brand', where));
        spine.append(el('strong', 'frk-card__rank', card.rank === null ? '★' : String(card.rank)));

        const art = el('div', 'frk-card__art');
        if (card.media.length) {
            const [first, ...rest] = card.media;
            if (!/\.(mp4|webm)$/i.test(first)) art.append(media(first, rest, 'frk-card__blur'));
            art.append(media(first, rest, 'frk-card__img'));
        }

        const info = el('div', 'frk-card__info');
        const name = el('h3', 'frk-card__name', card.name);
        if (String(card.name).split(' ').some((w) => w.length >= 12) || String(card.name).length > 18) name.classList.add('frk-card__name--long');
        info.append(name);
        if (card.by) info.append(el('p', 'frk-card__by', 'por ' + card.by));

        const foot = el('div', 'frk-card__foot');
        const pips = el('span', 'frk-card__pips');
        for (let i = 0; i < 7; i++) pips.append(el('i', i < PIPS[card.tier] ? 'on' : ''));
        foot.append(el('span', 'frk-card__tier', card.tierName), pips);
        info.append(foot);

        inner.append(spine, art, info);
        if (variant === 'holo') inner.append(el('div', 'frk-card__holo'));
        if (variant === 'rota') inner.append(el('div', 'frk-card__crack'), el('span', 'frk-card__stamp', 'ROTA'));
        root.append(inner);
        return root;
    }

    function select(label, options, value, onChange) {
        const wrap = el('label', 'frk-preview__filter', label);
        const s = el('select');
        options.forEach(([v, text]) => {
            const o = el('option', '', text);
            o.value = v;
            s.append(o);
        });
        s.value = value;
        s.addEventListener('change', () => onChange(s.value));
        wrap.append(s);
        return wrap;
    }

    function draw(box, { cards, tierNames }) {
        const grid = el('div', 'frk-grid');
        const count = el('p', 'frk-preview__count');
        const fill = () => {
            const shown = cards.filter((c) => filters.tier === 'all' || c.tier === filters.tier);
            count.textContent = shown.length ? `${shown.length} cartas` : 'Todavía no hay cartas de este tier.';
            grid.replaceChildren(...shown.map((c) => renderCard(c, filters.variant)));
        };
        const tiers = [['all', 'Todos'], ...Object.keys(PIPS).reverse().map((id) => [id, tierNames[id] || id])];
        const bar = el('div', 'frk-preview__bar');
        bar.append(
            select('Tier', tiers, filters.tier, (v) => { filters.tier = v; fill(); }),
            select('Variante', Object.entries(VARIANTS), filters.variant, (v) => { filters.variant = v; fill(); }),
        );
        box.replaceChildren(
            el('h1', '', 'List-gacha'),
            el('p', 'frk-preview__note', 'Vista previa de todas las cartas que existen. Todavía no son tuyas.'),
            bar, count, grid,
        );
        fill();
    }

    function preview(container) {
        if (container.querySelector('.frk-preview')) return; // ya montada
        const box = el('div', 'frk-preview');
        box.append(el('p', 'frk-preview__note', 'Cargando cartas…'));
        container.replaceChildren(box);
        loadCatalog().then((catalog) => draw(box, catalog)).catch((e) => {
            console.error('No se pudo armar el catálogo:', e);
            box.replaceChildren(el('p', 'frk-preview__note', 'No se pudo cargar el catálogo. Recarga la página.'));
            box.classList.remove('frk-preview');
        });
    }

    window.FrakaCards = { loadCatalog, renderCard, preview };
})();