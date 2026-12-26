// Demon Roulette. Script clásico: se carga DESPUÉS de main.js
// (usa globalLevels, definido allí).

const roulette = {
    levels: [],       
    progression: [],  
    givenUp: false,
    showRemaining: false,

    get currentLevel() {
        return this.levels[this.progression.length];
    },
    get currentPercentage() {
        return this.progression[this.progression.length - 1] || 0;
    },
    get hasCompleted() {
        return (
            this.progression[this.progression.length - 1] >= 100 ||
            this.progression.length === this.levels.length
        );
    },
    // Desde que sale el primer nivel hasta rendirse o completar
    get inProgress() {
        return this.levels.length > 0 && !this.givenUp && !this.hasCompleted;
    },
    get isActive() {
        return this.progression.length > 0 && !this.givenUp && !this.hasCompleted;
    },
};

// ── Rueda ────────────────────────────────────────────────────────────
// 12 sectores que se rellenan con los niveles a medida que pasan. El cambio
// ocurre en la parte de arriba, que queda fuera de la vista.
const rouletteWheel = (function () {
    const SVG = 'http://www.w3.org/2000/svg';
    const SLOTS = 12;
    const STEP = 360 / SLOTS;
    const IDLE_SPEED = 0.2;       // sectores por segundo en reposo
    const SPIN_SECTORS = 7;       // sectores recorridos por cada segundo de giro
    const HIT_ANGLE = 22;         // grados que se dobla la flecha al chocar un borde
    const HIT_GAP = 70;           // ms mínimos entre golpes (a toda velocidad no tiembla)

    let box, svg, slots = [];
    let pool = [];
    let position = 0; // qué índice de la lista está bajo la flecha
    let geo = null;
    let last = 0;
    let spin = null;
    // En la posición n pasa pool[n + offset]. Al girar, desde `seam` (todavía
    // oculto) se usa otro desfase para que el nivel sorteado caiga en la flecha.
    let offset = 0;
    let nextOffset = 0;
    let seam = Infinity;
    let pinned = null;            // nivel sorteado que ya no está en la rueda
    let pointer = null;
    let edge = null;              // último borde que pasó por la flecha
    let hitAt = -Infinity;

    function node(tag, attrs, parent) {
        const n = document.createElementNS(SVG, tag);
        Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
        if (parent) parent.appendChild(n);
        return n;
    }

    const mod = (a, b) => ((a % b) + b) % b;

    const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function levelAt(index) {
        if (pinned && pinned.index === index) return pinned.level;
        if (!pool.length) return null;
        return pool[mod(index + (index >= seam ? nextOffset : offset), pool.length)];
    }

    // Hace que en la posición `target` esté ese nivel
    function aim(level, target) {
        const i = pool.findIndex(l => l.id === level.id);
        pinned = i === -1 ? { index: target, level: rouletteFindLevel(level) } : null;
        nextOffset = i === -1 ? offset : mod(i - target, pool.length);
    }

    function redraw() {
        slots.forEach(slot => { slot.index = null; });
        draw();
    }

    // Tamaños que obligan a redibujar: el hueco disponible y si se ve el cartel
    function layoutKey() {
        const stage = box.parentElement;
        const card = document.getElementById('roulette-current-panel');
        return `${stage.clientWidth}x${stage.clientHeight}x${card.offsetHeight}`;
    }

    function build() {
        box.style.maxHeight = '';
        const w = box.clientWidth;
        const available = box.clientHeight;
        if (!w || !available) return;

        // Semicírculo: el centro va en el borde superior, así la mitad de arriba
        // (donde se cambian los niveles) nunca se ve.
        const gap = 26; // espacio para la flecha
        const r = Math.min(available - gap, w / 2 - 4);
        const h = r + gap;
        box.style.maxHeight = `${h}px`; // el cartel queda pegado a la flecha
        const half = (STEP / 2) * Math.PI / 180;
        const x = r * Math.cos(half);
        const y = r * Math.sin(half);
        geo = { r, cx: w / 2, cy: 0, key: layoutKey() };

        svg = node('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}`, 'aria-hidden': 'true' });
        const defs = node('defs', {}, svg);
        const shine = node('linearGradient', { id: 'roulette-pointer-fill', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
        node('stop', { offset: 0, class: 'rw-pointer-top' }, shine);
        node('stop', { offset: 1, class: 'rw-pointer-bottom' }, shine);
        const wedge = `M0 0 L${x} ${-y} A${r} ${r} 0 0 1 ${x} ${y} Z`;
        node('path', { d: wedge }, node('clipPath', { id: 'roulette-wedge' }, defs));

        slots = [];
        for (let k = 0; k < SLOTS; k++) {
            const g = node('g', {}, svg);
            node('path', { d: wedge, class: 'rw-bg' }, g);
            const image = node('image', {
                x: r * 0.14, y: -y, width: r * 0.86, height: y * 2,
                preserveAspectRatio: 'xMidYMid slice', 'clip-path': 'url(#roulette-wedge)',
            }, g);
            node('path', { d: wedge, class: 'rw-shade' }, g);
            const label = node('text', { x: r - 14, y: 0, class: 'rw-name' }, g);
            label.style.fontSize = `${Math.max(12, Math.min(24, r * 0.058))}px`;
            node('path', { d: wedge, class: 'rw-edge' }, g);
            slots.push({ g, image, label, index: null });
        }

        node('circle', { cx: geo.cx, cy: geo.cy, r, class: 'rw-rim' }, svg);
        node('circle', { cx: geo.cx, cy: geo.cy, r: r * 0.16, class: 'rw-hub' }, svg);
        const tip = geo.cy + r - 14;
        // Triángulo de 30×34 con las puntas redondeadas (la curva de arriba
        // empieza 3px más alto para que la punta visible siga en el mismo lugar)
        const px = geo.cx;
        pointer = node('path', {
            d: `M${px - 3} ${tip + 3.8} Q${px} ${tip - 3} ${px + 3} ${tip + 3.8}`
                + ` L${px + 13.3} ${tip + 27.2} Q${px + 16} ${tip + 34} ${px + 9} ${tip + 34}`
                + ` L${px - 9} ${tip + 34} Q${px - 16} ${tip + 34} ${px - 13.3} ${tip + 27.2} Z`,
            class: 'rw-pointer',
        }, svg);

        box.replaceChildren(svg);
        draw();
    }

    function fill(slot, index) {
        slot.index = index;
        slot.image.removeAttribute('href');
        const level = levelAt(index);
        if (!level) { slot.label.textContent = ''; return; }

        const size = parseFloat(slot.label.style.fontSize);
        const max = Math.floor((geo.r * 0.68) / (size * 0.58));
        slot.label.textContent = level.name.length > max ? `${level.name.slice(0, max - 1)}…` : level.name;

        rouletteResolveThumb(level).then(url => {
            if (url && slot.index === index) slot.image.setAttribute('href', url);
        });
    }

    function draw() {
        if (!geo) return;
        const center = Math.round(position);
        for (let index = center - SLOTS / 2; index < center + SLOTS / 2; index++) {
            const slot = slots[mod(index, SLOTS)];
            if (slot.index !== index) fill(slot, index);
            const angle = 90 - (index - position) * STEP; // 90° = hacia la flecha
            slot.g.setAttribute('transform', `translate(${geo.cx} ${geo.cy}) rotate(${angle})`);
        }
    }

    function setPool(levels) {
        pool = levels;
        offset = 0;
        seam = Infinity;
        pinned = null;
        redraw();
    }

    // Sin animación: para una partida que ya estaba empezada
    function placeAt(level) {
        position = Math.round(position);
        edge = null; // el salto no cuenta como golpe
        seam = Infinity;
        aim(level, position);
        offset = nextOffset;
        redraw();
    }

    function spinTo(level, seconds, done) {
        if (!pool.length) setPool(rouletteWheelLevels());
        const start = Math.ceil(position);
        // Con "reducir movimiento" el giro dura lo mismo pero recorre mucho menos
        const sectors = reducedMotion() ? 2 : SPIN_SECTORS;
        const target = start + Math.max(SLOTS, Math.round(seconds * sectors));
        if (window.matchMedia('(max-width: 768px)').matches) {
            box.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
        }
        pinned = null;
        aim(level, target);
        seam = start + SLOTS / 2 + 1;
        spin = { from: position, to: target, start: performance.now(), ms: seconds * 1000, done };
        // Miniaturas del recorrido, pedidas de antemano
        for (let i = seam; i <= target + SLOTS / 2; i++) {
            const next = levelAt(i);
            if (next) rouletteResolveThumb(next);
        }
    }

    function advanceSpin(now) {
        const t = Math.max(0, Math.min(1, (now - spin.start) / spin.ms));
        position = spin.from + (spin.to - spin.from) * (1 - Math.pow(1 - t, 4)); // frena suave
        draw();
        if (t < 1) return;
        const { done } = spin;
        spin = null;
        offset = nextOffset;
        seam = Infinity;
        rouletteAudio.land();
        done();
    }

    // La flecha recibe un golpe cada vez que un borde entre sectores la cruza
    // y vuelve como un resorte
    function swing(now) {
        if (!pointer) return;
        const passed = Math.floor(position + 0.5); // los bordes están en n + 0,5
        const hit = edge !== null && passed !== edge;
        edge = passed;
        if (hit && now - hitAt >= HIT_GAP) {
            hitAt = now;
            if (spin) rouletteAudio.tick(); // en reposo se mueve sin sonar
        }
        if (reducedMotion()) { pointer.removeAttribute('transform'); return; }

        const t = now - hitAt;
        // La rueda empuja la punta hacia la izquierda (ángulo negativo)
        const angle = t < 450 ? -HIT_ANGLE * Math.exp(-t / 90) * Math.cos(t / 30) : 0;
        const pivot = geo.cy + geo.r + 20; // base del triángulo
        pointer.setAttribute('transform', `rotate(${angle.toFixed(2)} ${geo.cx} ${pivot})`);
    }

    function tick(now) {
        requestAnimationFrame(tick);
        const dt = Math.min((now - last) / 1000, 0.1);
        last = now;
        const section = document.getElementById('tab-roulette');
        if (!section.classList.contains('active')) return;

        if (!pool.length) {
            if (!globalLevels.length) return;
            setPool(rouletteWheelLevels());
            if (roulette.inProgress) placeAt(roulette.currentLevel);
            rouletteSyncSettings(); // ya se puede mostrar cuántos niveles hay
            if (roulette.levels.length) rouletteRender(); // historial con récords ya cargados
        }
        if (!geo || geo.key !== layoutKey()) build();
        if (spin) {
            advanceSpin(now);
        } else {
            // Con una partida en curso se queda quieta en el nivel que salió
            if (!roulette.inProgress && !reducedMotion()) {
                position += IDLE_SPEED * dt;
            }
            draw();
        }
        swing(now);
    }

    function init() {
        box = document.getElementById('roulette-wheel');
        requestAnimationFrame(tick);
    }

    return { init, setPool, spinTo, spinning: () => spin !== null };
})();

// ── Ajustes ──────────────────────────────────────────────────────────
const ROULETTE_SETTINGS_KEY = 'fraka_roulette_settings';
const rouletteSettings = { top: true, legacy: false, order: 'rank', seed: 1, duration: 5 };

function rouletteLoadSettings() {
    try {
        const saved = JSON.parse(localStorage.getItem(ROULETTE_SETTINGS_KEY)) || {};
        if (typeof saved.top === 'boolean') rouletteSettings.top = saved.top;
        if (typeof saved.legacy === 'boolean') rouletteSettings.legacy = saved.legacy;
        if (['rank', 'random', 'az'].includes(saved.order)) rouletteSettings.order = saved.order;
        if (Number.isInteger(saved.seed)) rouletteSettings.seed = saved.seed;
        if (saved.duration >= 3 && saved.duration <= 10) rouletteSettings.duration = saved.duration;
    } catch (_) { /* sin almacenamiento o dato roto: valores por defecto */ }
    if (!rouletteSettings.top && !rouletteSettings.legacy) rouletteSettings.top = true;
}

function rouletteSaveSettings() {
    try {
        localStorage.setItem(ROULETTE_SETTINGS_KEY, JSON.stringify(rouletteSettings));
    } catch (_) { /* el ajuste vale solo para esta visita */ }
}

// Niveles que entran en el sorteo (sin ordenar)
function rouletteEligibleLevels() {
    return globalLevels.filter(l => (l.rank <= LEGACY_THRESHOLD ? rouletteSettings.top : rouletteSettings.legacy));
}

// Mismo conjunto, en el orden en que pasa por la rueda
function rouletteWheelLevels() {
    const levels = rouletteEligibleLevels();
    if (rouletteSettings.order === 'az') {
        return levels.sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
    }
    if (rouletteSettings.order === 'random') {
        // Con semilla, para que el orden sea el mismo al recargar
        let seed = rouletteSettings.seed;
        const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
        for (let i = levels.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [levels[i], levels[j]] = [levels[j], levels[i]];
        }
    }
    return levels;
}

function rouletteSyncSettings() {
    const top = document.getElementById('roulette-opt-top');
    const legacy = document.getElementById('roulette-opt-legacy');
    top.checked = rouletteSettings.top;
    legacy.checked = rouletteSettings.legacy;
    document.getElementById('roulette-btn-az').setAttribute('aria-pressed', String(rouletteSettings.order === 'az'));
    document.getElementById('roulette-btn-shuffle').setAttribute('aria-pressed', String(rouletteSettings.order === 'random'));
    document.getElementById('roulette-settings-fields').disabled = roulette.inProgress;

    const count = globalLevels.length ? `${rouletteEligibleLevels().length} niveles en la rueda` : '';
    document.getElementById('roulette-settings-count').textContent =
        roulette.inProgress ? 'Bloqueado hasta terminar la partida o rendirte.' : count;
}

function rouletteApplySettings() {
    rouletteSaveSettings();
    rouletteSyncSettings();
    rouletteWheel.setPool(rouletteWheelLevels());
}

function rouletteInitSettings() {
    rouletteLoadSettings();

    ['top', 'legacy'].forEach(key => {
        document.getElementById(`roulette-opt-${key}`).addEventListener('change', e => {
            const other = key === 'top' ? 'legacy' : 'top';
            if (!e.target.checked && !rouletteSettings[other]) {
                e.target.checked = true;
                rouletteToast('Tiene que quedar al menos una opción activa.');
                return;
            }
            rouletteSettings[key] = e.target.checked;
            rouletteApplySettings();
        });
    });

    document.getElementById('roulette-btn-shuffle').addEventListener('click', () => {
        rouletteSettings.order = 'random';
        rouletteSettings.seed = 1 + Math.floor(Math.random() * 2147483000);
        rouletteApplySettings();
    });

    // Segundo clic en A-Z: vuelve al orden de la lista
    document.getElementById('roulette-btn-az').addEventListener('click', () => {
        rouletteSettings.order = rouletteSettings.order === 'az' ? 'rank' : 'az';
        rouletteApplySettings();
    });

    const duration = document.getElementById('roulette-opt-duration');
    const durationValue = document.getElementById('roulette-duration-value');
    duration.value = rouletteSettings.duration;
    durationValue.textContent = `${rouletteSettings.duration} s`;
    duration.addEventListener('input', () => {
        rouletteSettings.duration = Number(duration.value);
        durationValue.textContent = `${duration.value} s`;
        rouletteSaveSettings();
    });

    rouletteSyncSettings();
}

function rouletteInit() {
    rouletteWheel.init();
    rouletteInitSettings();
    document.getElementById('roulette-btn-start').addEventListener('click', rouletteStart);
    document.getElementById('roulette-btn-giveup').addEventListener('click', rouletteGiveUp);
    document.getElementById('roulette-btn-done').addEventListener('click', rouletteDone);
    rouletteInitSound();

    const saved = JSON.parse(localStorage.getItem('fraka_roulette'));
    if (saved && saved.levels && saved.progression) {
        roulette.levels = saved.levels;
        roulette.progression = saved.progression;
        roulette.givenUp = saved.givenUp || false;
        rouletteRender();
    }
}

function rouletteShuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function rouletteInitSound() {
    const button = document.getElementById('roulette-btn-sound');
    const sync = () => {
        const muted = rouletteAudio.isMuted();
        button.textContent = muted ? 'Sonido: apagado' : 'Sonido: activado';
        button.setAttribute('aria-pressed', String(!muted));
    };
    button.addEventListener('click', () => {
        rouletteAudio.unlock();
        rouletteAudio.setMuted(!rouletteAudio.isMuted());
        sync();
    });
    sync();
}

async function rouletteStart() {
    rouletteAudio.unlock();
    if (roulette.isActive) {
        rouletteToast('Rendite antes de iniciar una nueva ruleta.');
        return;
    }
    if (globalLevels.length === 0) {
        rouletteToast('No hay niveles cargados todavía.');
        return;
    }
    if (rouletteWheel.spinning() || !(await rouletteConfirmFirst())) return;

    const mapped = rouletteEligibleLevels().map(lvl => ({
        rank: lvl.rank,
        id: lvl.id,
        name: lvl.name,
        video: lvl.verification || '',
    }));

    roulette.levels = rouletteShuffle(mapped).slice(0, 100);
    roulette.progression = [];
    roulette.givenUp = false;
    roulette.showRemaining = false;

    rouletteSave();
    rouletteSpin();
}

function rouletteSpin() {
    rouletteWheel.spinTo(roulette.currentLevel, rouletteSettings.duration, rouletteRender);
    rouletteRender();
}

// En el primer nivel, antes de poner un porcentaje, cambiarlo pide confirmación
function rouletteConfirmFirst() {
    if (!roulette.inProgress || roulette.progression.length > 0) return Promise.resolve(true);
    return rouletteConfirm('Todavía no pusiste un porcentaje en el primer nivel. ¿Seguro que querés descartarlo?');
}

// Popup propio en lugar de confirm(). Devuelve true solo con "Sí, frakasé";
// "No, seguir", Escape y clic fuera del cuadro devuelven false.
function rouletteConfirm(message) {
    return new Promise(resolve => {
        const dialog = document.createElement('dialog');
        dialog.className = 'roulette-confirm';
        dialog.setAttribute('aria-labelledby', 'roulette-confirm-text');
        dialog.innerHTML = `
            <div class="roulette-confirm__box">
                <p id="roulette-confirm-text"></p>
                <div class="roulette-confirm__actions">
                    <button type="button" class="btn btn--primary" data-answer="yes">Sí, frakasé</button>
                    <button type="button" class="btn btn--secondary" data-answer="no" autofocus>No, seguir</button>
                </div>
            </div>`;
        dialog.querySelector('p').textContent = message;
        dialog.addEventListener('click', e => {
            if (e.target === dialog) { dialog.close(); return; }
            const button = e.target.closest('button[data-answer]');
            if (button) dialog.close(button.dataset.answer);
        });
        dialog.addEventListener('close', () => {
            dialog.remove();
            resolve(dialog.returnValue === 'yes');
        });
        document.body.appendChild(dialog);
        dialog.showModal();
    });
}

function rouletteDone() {
    rouletteAudio.unlock();
    if (rouletteWheel.spinning()) return;
    const input = document.getElementById('roulette-percent-input');
    const val = parseInt(input.value);

    if (!val || isNaN(val)) { rouletteToast('Ingresá un porcentaje válido.'); return; }
    if (val <= roulette.currentPercentage || val > 100) { rouletteToast('Porcentaje inválido.'); return; }

    roulette.progression.push(val);
    input.value = '';

    rouletteSave();
    if (roulette.inProgress) rouletteSpin();
    else rouletteRender();
}

async function rouletteGiveUp() {
    if (rouletteWheel.spinning() || !(await rouletteConfirmFirst())) return;
    roulette.givenUp = true;
    localStorage.removeItem('fraka_roulette');
    rouletteRender();
}

function rouletteSave() {
    localStorage.setItem('fraka_roulette', JSON.stringify({
        levels: roulette.levels,
        progression: roulette.progression,
        givenUp: roulette.givenUp,
    }));
}

// Mismo aviso que "Copiado" al pulsar la ID de un nivel (estilo .copy-toast)
function rouletteToast(msg) {
    document.querySelectorAll('.copy-toast.roulette-notice').forEach(t => t.remove());
    const toast = document.createElement('div');
    toast.className = 'copy-toast roulette-notice';
    toast.setAttribute('role', 'status');
    toast.textContent = msg;
    document.body.appendChild(toast);

    setTimeout(() => toast.classList.add('show'), 10);
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 2000);
}

// ── Miniaturas ───────────────────────────────────────────────────────
// Igual que la lista: primero la verificación y después los récords.
const rouletteThumbs = new Map(); // id de nivel → Promise<url | ''>

function rouletteFindLevel(level) {
    return globalLevels.find(l => l.id === level.id) || level;
}

function rouletteResolveThumb(level) {
    const full = rouletteFindLevel(level);
    if (rouletteThumbs.has(full.id)) return rouletteThumbs.get(full.id);

    const urls = [full.verification || full.video]
        .concat(Array.isArray(full.records) ? full.records.map(r => r && r.link) : []);
    const ids = [...new Set(urls.map(getYouTubeVideoId).filter(id => /^[\w-]{11}$/.test(id)))];

    const promise = new Promise(resolve => {
        const next = i => {
            if (i >= ids.length) { resolve(''); return; }
            const url = `https://img.youtube.com/vi/${ids[i]}/mqdefault.jpg`;
            const img = new Image();
            // Un video borrado devuelve un gris de 120px en lugar de dar error
            img.onload = () => (img.naturalWidth > 120 ? resolve(url) : next(i + 1));
            img.onerror = () => next(i + 1);
            img.src = url;
        };
        next(0);
    });
    // Antes de que carguen los niveles no se conocen los récords: no se cachea
    if (globalLevels.length) rouletteThumbs.set(full.id, promise);
    return promise;
}

function rouletteThumbHtml(index) {
    return `<div class="roulette-level__thumb"><img data-level-index="${index}" alt=""></div>`;
}

function rouletteHydrateThumbs(list) {
    list.querySelectorAll('img[data-level-index]').forEach(img => {
        const level = roulette.levels[Number(img.dataset.levelIndex)];
        if (!level) return;
        rouletteResolveThumb(level).then(url => { if (url) img.src = url; });
    });
}

function rouletteRender() {
    const list = document.getElementById('roulette-levels-list');
    const currentPanel = document.getElementById('roulette-current-panel');
    const btnStart = document.getElementById('roulette-btn-start');
    const btnGiveUp = document.getElementById('roulette-btn-giveup');

    btnStart.textContent = roulette.levels.length === 0 ? 'INICIAR' : 'REINICIAR';
    btnGiveUp.style.display = roulette.inProgress ? 'block' : 'none';
    rouletteSyncSettings();

    // Mientras gira no se adelanta el resultado
    const spinning = rouletteWheel.spinning();
    btnStart.disabled = spinning;
    btnGiveUp.disabled = spinning;
    document.getElementById('roulette-percent-input').disabled = spinning;
    document.getElementById('roulette-btn-done').disabled = spinning;

    if (roulette.levels.length > 0 && !roulette.hasCompleted && !roulette.givenUp) {
        const cur = roulette.currentLevel;
        document.getElementById('roulette-current-name').textContent = spinning ? 'Girando…' : cur.name;
        document.getElementById('roulette-current-rank').textContent = spinning ? '#?' : `#${cur.rank} de la lista`;
        const input = document.getElementById('roulette-percent-input');
        input.min = roulette.currentPercentage + 1;
        input.placeholder = `Mínimo ${roulette.currentPercentage + 1}%`;
        currentPanel.style.display = 'block';
    } else {
        currentPanel.style.display = 'none';
    }

    if (roulette.levels.length === 0) {
        list.innerHTML = `<div class="roulette-empty"><p>Iniciá la ruleta para comenzar.</p></div>`;
        return;
    }

    let html = '';

    roulette.progression.forEach((pct, i) => {
        const lvl = roulette.levels[i];
        html += `
            <div class="roulette-level roulette-level--done">
                ${rouletteThumbHtml(i)}
                <div class="roulette-level__meta">
                    <span class="roulette-level__rank">#${lvl.rank}</span>
                    <span class="roulette-level__name">${escapeHtml(lvl.name)}</span>
                    <span class="roulette-level__pct roulette-level__pct--done">${pct}%</span>
                </div>
            </div>`;
    });

    if (!spinning && !roulette.hasCompleted && !roulette.givenUp && roulette.currentLevel) {
        const cur = roulette.currentLevel;
        html += `
            <div class="roulette-level roulette-level--current">
                ${rouletteThumbHtml(roulette.progression.length)}
                <div class="roulette-level__meta">
                    <span class="roulette-level__rank">#${cur.rank}</span>
                    <span class="roulette-level__name">${escapeHtml(cur.name)}</span>
                    <span class="roulette-level__pct">EN CURSO</span>
                </div>
            </div>`;
    }

    if (roulette.givenUp || roulette.hasCompleted) {
        const best = roulette.currentPercentage;
        const title = best >= 100 ? '¡Llegaste al 100%!'
            : roulette.givenUp ? 'Te rendiste'
            : '¡Completaste todos los niveles!';
        const canReveal = roulette.givenUp && best < 99;
        html = `
            <div class="roulette-results">
                <h2>${title}</h2>
                <div class="roulette-results__stats">
                    <p><strong>${roulette.progression.length}</strong>Niveles completados</p>
                    <p><strong>${best}%</strong>Porcentaje más alto</p>
                </div>
                ${canReveal ? `<button class="btn btn--secondary" onclick="rouletteToggleRemaining()">${roulette.showRemaining ? 'Ocultar' : 'Ver'} niveles restantes</button>` : ''}
            </div>` + html;

        if (canReveal && roulette.showRemaining) {
            // Solo hasta el 100%: más allá no habría partida
            const remaining = roulette.levels.slice(roulette.progression.length + 1, roulette.progression.length + 100 - best);
            remaining.forEach((lvl, i) => {
                html += `
                    <div class="roulette-level roulette-level--remaining">
                        ${rouletteThumbHtml(roulette.progression.length + 1 + i)}
                        <div class="roulette-level__meta">
                            <span class="roulette-level__rank">#${lvl.rank}</span>
                            <span class="roulette-level__name">${escapeHtml(lvl.name)}</span>
                            <span class="roulette-level__pct roulette-level__pct--fail">${best + 2 + i}%</span>
                        </div>
                    </div>`;
            });
        }
    }

    list.innerHTML = html || `<div class="roulette-empty"><p>Girando…</p></div>`;
    rouletteHydrateThumbs(list);

    // En partida se ve el último nivel; al terminar, el resumen de arriba
    const history = list.parentElement;
    history.scrollTop = roulette.inProgress ? history.scrollHeight : 0;
}

function rouletteToggleRemaining() {
    roulette.showRemaining = !roulette.showRemaining;
    rouletteRender();
}

document.addEventListener('DOMContentLoaded', rouletteInit);