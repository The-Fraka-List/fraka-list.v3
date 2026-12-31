// ══════════════════════════════════════════════════════════════════════════════
//  CONFIGURACIÓN DE LA PANTALLA DE BIENVENIDA
//  Editá este bloque para cambiar textos, nombres y enlaces.
//  No necesitás tocar nada más abajo de la línea de separación.
// ══════════════════════════════════════════════════════════════════════════════

const WELCOME_CONFIG = {

    // ── Descripción principal ───────────────────────────────────────────────
    descripcion: `Una lista la cual recopila record EXTREMES que se pasa los miembros del Fraka Clan.
Cada nivel es verificado y clasificado por dificultad real, construida por y para la comunidad.
Solamente se mete los RECORDS de las personas activas y que tengan el rol FRAKA VIP dentro del server. Si dejas de ser activo y pierdes ese ROL tus records dejarán de aparecer en la LISTA y LEADERBOARD.`,

    // ── Texto del botón que lleva a la lista ────────────────────────────────
    botonLista: 'Ver la Lista',

    // ── Descripciones bajo las etiquetas Owners y Helpers ──────────────────
    // Dejá '' para no mostrar nada. Podés usar varias líneas.
    descripcionOwners: `Los fundadores de la Fraka List.`,
    descripcionHelpers: `Los que ayudan a revisar records y mantener la lista al día.`,

    // ── Fotos de las tarjetas (automáticas) ────────────────────────────────
    // Orden: foto → Discord (perfil vinculado) → assets/img/pfp/ → inicial.
    // perfil: opcional, nombre con el que aparece en los records, si es distinto de 'nombre'.
    // foto:   opcional, ruta o link para forzar una imagen.

    // ── Owners de la lista ─────────────────────────────────────────────────
    // url: opcional. Si está vacío o null, la tarjeta no es clickeable.
    owners: [
        { nombre: 'TheGlaiCat',    url: 'https://twitch.tv/theglaicat' },
        { nombre: 'xReizer',  url: 'https://www.twitch.tv/xreizer_8' },
        { nombre: 'Kepta_bb',  url: 'https://www.twitch.tv/kepta_bb' },
        { nombre: 'S3b4s506_',  url: 'https://twitch.tv/sebastianrm506' },
    ],

    // ── Helpers ────────────────────────────────────────────────────────────
    helpers: [
        { nombre: 'hanky_rawr', url: null },
        { nombre: 'Fiumba_47', url: null },
        { nombre: 'Aku', url: null },
        { nombre: 'juniorlock123', url: null, perfil: 'Juniorlock' },
        { nombre: 'Toxic', url: null },
        { nombre: 'flippyxdxd', url: null },
        { nombre: 'bloxxy0497', url: null }
    ],

    // ── Listas de referencia ────────────────────────────────────────────────
    // imagen: ruta relativa al archivo de imagen (desde la raíz del sitio).
    // Las listas en las que se basa la Fraka List para su sistema de puntos / criterios.
    listas: [
        {
            nombre: 'AREDL',
            url: 'https://aredl.net/',
            imagen: 'assets/img/AREDL.webp',
            descripcion: 'The All Rated Extreme Demons List (AREDL).',
        },
        {
            nombre: 'Insane Demon List',
            url: 'https://insanedemonlist.com/',
            imagen: 'assets/img/idl.ico',
            descripcion: 'The Official Demonlist that has insane demons ranked based on difficulty!',
        }
    ],
};


// ══════════════════════════════════════════════════════════════════════════════
//  RENDERIZADO — no necesitás editar nada debajo de esta línea
// ══════════════════════════════════════════════════════════════════════════════

(function renderWelcome() {

    // Genera la inicial del nombre para el avatar
    function inicial(nombre) {
        return nombre.trim().charAt(0).toUpperCase();
    }

    // Genera una tarjeta de persona (owner o editor)
    function personaHTML(persona, rol) {
        const tieneLink = persona.url && persona.url.trim() !== '';
        const tag       = tieneLink ? 'a' : 'div';
        const href      = tieneLink ? `href="${persona.url}" target="_blank" rel="noopener noreferrer"` : '';
        const noLink    = tieneLink ? '' : 'welcome-person--no-link';

        return `
            <${tag} ${href} class="welcome-person ${noLink}" aria-label="${persona.nombre}">
                <div class="welcome-person__avatar" data-perfil="${persona.perfil || persona.nombre}" data-foto="${persona.foto || ''}">${inicial(persona.nombre)}</div>
                <span class="welcome-person__role">${rol}</span>
                <span class="welcome-person__name">${persona.nombre}</span>
            </${tag}>
        `;
    }

    // Descripción bajo una etiqueta (vacía = no se muestra)
    function descripcionHTML(texto) {
        const limpio = (texto || '').trim();
        return limpio ? `<p class="welcome-section__desc">${limpio}</p>` : '';
    }

    // Prueba las imágenes en orden y pone la primera que cargue.
    // Si ninguna carga, queda la inicial.
    function ponerFoto(avatar, candidatas) {
        if (!candidatas.length) return;
        const [src, ...resto] = candidatas;
        const img = new Image();
        img.className = 'welcome-person__img';
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.onload = () => avatar.replaceChildren(img);
        img.onerror = () => ponerFoto(avatar, resto);
        img.src = src;
    }

    async function cargarFotos() {
        const perfiles = window.FrakaProfiles;
        if (perfiles) await perfiles.ready;

        document.querySelectorAll('#tab-welcome .welcome-person__avatar').forEach(avatar => {
            const { perfil, foto } = avatar.dataset;
            const id = perfiles ? perfiles.identify(perfil) : null;
            // Perfil oculto (perdió el rol): no se usan sus fotos automáticas
            if (id && id.hidden) return ponerFoto(avatar, foto ? [foto] : []);

            const nombre = id ? id.name : perfil;
            const locales = ['png', 'webp', 'gif', 'jpg', 'jpeg']
                .map(ext => `assets/img/pfp/${encodeURIComponent(nombre)}.${ext}`);
            ponerFoto(avatar, [foto, id && id.avatarUrl, ...locales].filter(Boolean));
        });
    }

    // Genera una tarjeta de lista de referencia
    function listaHTML(lista) {
        return `
            <a href="${lista.url}"
               target="_blank"
               rel="noopener noreferrer"
               class="welcome-list-card"
               aria-label="Ir a ${lista.nombre}">
                <img src="${lista.imagen}"
                     alt="${lista.nombre}"
                     class="welcome-list-card__img">
                <span class="welcome-list-card__name">${lista.nombre}</span>
                <p class="welcome-list-card__desc">${lista.descripcion}</p>
                <span class="welcome-list-card__arrow">Visitar ↗</span>
            </a>
        `;
    }

    const ownersHTML  = WELCOME_CONFIG.owners.map(p => personaHTML(p, 'Owner')).join('');
    const helpersHTML = WELCOME_CONFIG.helpers.map(p => personaHTML(p, 'Helper')).join('');
    const listasHTML   = WELCOME_CONFIG.listas.map(listaHTML).join('');

    // Descripción: preserva saltos de línea como párrafos
    const parrafos = WELCOME_CONFIG.descripcion
        .split('\n')
        .map(l => l.trim())
        .filter(l => l.length > 0)
        .map(l => `<p class="welcome-hero__desc">${l}</p>`)
        .join('');

    const section = document.getElementById('tab-welcome');
    if (!section) return;

    section.innerHTML = `

        <!-- ── Hero ─────────────────────────────────────────────────────── -->
        <div class="welcome-hero">
            <span class="welcome-hero__eyebrow">Fraka List · GD Community</span>
            <h1 class="welcome-hero__title">
                THE <span>FRAKA</span> LIST
            </h1>
            ${parrafos}
            <div class="welcome-hero__actions">
                <button
                    class="btn btn--primary"
                    onclick="window.location.hash='list'"
                    aria-label="${WELCOME_CONFIG.botonLista}">
                    ${WELCOME_CONFIG.botonLista} →
                </button>
                <button
                    class="btn btn--secondary"
                    onclick="window.location.hash='leaderboard'"
                    aria-label="Ver Leaderboard">
                    Leaderboard
                </button>
            </div>
        </div>

        <!-- ── Owners y Helpers ──────────────────────────────────────────── -->
        <div class="welcome-section">
            <div class="welcome-team-groups">
                <div class="welcome-team-group">
                    <div class="welcome-section__header">
                        <span class="welcome-section__label">Owners</span>
                        <div class="welcome-section__line"></div>
                    </div>
                    ${descripcionHTML(WELCOME_CONFIG.descripcionOwners)}
                    <div class="welcome-people-grid">
                        ${ownersHTML}
                    </div>
                </div>
                <div class="welcome-team-group">
                    <div class="welcome-section__header">
                        <span class="welcome-section__label">Helpers</span>
                        <div class="welcome-section__line"></div>
                    </div>
                    ${descripcionHTML(WELCOME_CONFIG.descripcionHelpers)}
                    <div class="welcome-people-grid">
                        ${helpersHTML}
                    </div>
                </div>
            </div>
        </div>

        <!-- ── Listas de referencia ──────────────────────────────────────── -->
        <div class="welcome-section">
            <div class="welcome-section__header">
                <span class="welcome-section__label">Nos basamos en</span>
                <div class="welcome-section__line"></div>
            </div>
            <div class="welcome-lists-grid">
                ${listasHTML}
            </div>
        </div>

    `;

    // profiles.js se carga después que este archivo: esperamos a que esté la página lista
    document.addEventListener('DOMContentLoaded', cargarFotos);
})();
