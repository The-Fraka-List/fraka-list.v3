// FRK-GACHA · etapa 1: acceso solo para betatesters, navbar propia y pantallas vacías.
// Esto solo decide qué se MUESTRA: el servidor vuelve a comprobar el rol en cada acción del gacha.
(function () {
    const root = document.documentElement;
    const section = document.getElementById('tab-gacha');

    const PAGES = {
        '': ['Gacha', 'Aquí van a estar los sobres, el tiempo de espera y un resumen de lo que juntaste.'],
        leaderboard: ['Leaderboard del gacha', 'Aquí va a estar el ranking por puntos de cartas.'],
        trade: ['Trade', 'Aquí se van a poder intercambiar cartas.'],
        list: ['List-gacha', 'Aquí van a estar todas las cartas.'],
    };

    // checking | allowed | denied | signedout | error
    let state = 'checking';
    let userKey = null;
    let seq = 0;

    function route() {
        const parts = window.location.hash.replace(/^#\/*/, '').toLowerCase().split('/');
        if (parts[0] !== 'gacha') return null;
        return PAGES[parts[1] || ''] ? (parts[1] || '') : '';
    }

    function render(title, text) {
        const box = document.createElement('div');
        box.className = 'gacha-page';
        const h = document.createElement('h1');
        h.textContent = title;
        const p = document.createElement('p');
        p.textContent = text;
        box.append(h, p);
        section.replaceChildren(box);
    }

    function sync() {
        const page = route();
        const allowed = state === 'allowed';
        root.classList.toggle('gacha-allowed', allowed);
        root.classList.toggle('gacha-mode', allowed && page !== null);

        const current = page === null ? null : (page ? 'gacha/' + page : 'gacha');
        document.querySelectorAll('[data-gacha-go]').forEach((b) => {
            if (b.dataset.gachaGo === current) b.setAttribute('aria-current', 'page');
            else b.removeAttribute('aria-current');
        });

        if (page === null) return;
        if (allowed && page === 'list') window.FrakaCards.preview(section);
        else if (allowed) render(...PAGES[page]);
        else if (state === 'checking') render('FRK-GACHA', 'Verificando tu acceso…');
        else if (state === 'signedout') render('FRK-GACHA', 'Inicia sesión con Discord para entrar.');
        else if (state === 'error') render('FRK-GACHA', 'No se pudo verificar tu acceso. Recarga la página.');
        else render('FRK-GACHA', 'El gacha está en pruebas: solo pueden entrar los betatesters.');
    }

    async function check(account) {
        const mine = ++seq;
        if (!account) { state = 'signedout'; userKey = null; sync(); return; }
        // Si es la misma persona se mantiene lo que ya se veía mientras se vuelve a comprobar.
        if (account.discord_id !== userKey) { state = 'checking'; userKey = account.discord_id; sync(); }
        try {
            const res = await window.frakaAuth.callProfiles('gacha_check');
            if (mine !== seq) return;
            state = res && res.beta === true ? 'allowed' : 'denied';
        } catch (e) {
            if (mine !== seq) return;
            console.warn('No se pudo comprobar el acceso al gacha:', e && e.code);
            state = 'error';
        }
        sync();
    }

    // Menú del celular (lo crea mobile-hamburger.js, que carga antes)
    const menu = document.querySelector('.nav__mobile-menu');
    if (menu) {
        const actions = menu.querySelector('.nav__mobile-actions');
        const add = (label, go, cls) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'nav__link-btn ' + cls;
            b.textContent = label;
            b.dataset.gachaGo = go;
            menu.insertBefore(b, actions);
        };
        add('FRK-GACHA', 'gacha', 'gacha-entry');
        document.querySelectorAll('.nav__links .gacha-only').forEach((b) => add(b.textContent, b.dataset.gachaGo, 'gacha-only'));
    }

    // El botón de entrada del escritorio usa data-route y ya lo maneja main.js.
    document.querySelectorAll('[data-gacha-go]').forEach((b) => {
        b.addEventListener('click', () => {
            window.location.hash = b.dataset.gachaGo;
            if (menu) {
                menu.classList.remove('open');
                document.querySelector('.nav__hamburger')?.classList.remove('open');
            }
        });
    });

    window.addEventListener('hashchange', sync);
    window.addEventListener('fraka-auth-change', (e) => check(e.detail && e.detail.account));
    sync();
})();