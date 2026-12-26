// Sonidos de la Demon Roulette, generados con Web Audio (sin archivos).
// Se carga ANTES de roulette.js.
const rouletteAudio = (function () {
    // Para cambiar de variante, cambiar estos dos nombres:
    const TICK = 'plastico';   // 'madera' | 'plastico' | 'metal'
    const LAND = 'campana';    // 'traba'  | 'campana'  | 'ambos'
    const MUTE_KEY = 'fraka_roulette_muted';

    let ctx = null;
    let noise = null;
    let muted = false;
    try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (_) { /* sin almacenamiento */ }

    // Un oscilador que se apaga solo
    function tone(c, t, type, from, to, gain, length) {
        const osc = c.createOscillator();
        const amp = c.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(from, t);
        if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + length);
        amp.gain.setValueAtTime(gain, t);
        amp.gain.exponentialRampToValueAtTime(0.001, t + length);
        osc.connect(amp).connect(c.destination);
        osc.start(t);
        osc.stop(t + length);
    }

    // Golpe de ruido filtrado: el "clac" del choque
    function click(c, t, freq, q, gain, length) {
        if (!noise || noise.sampleRate !== c.sampleRate) {
            noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.1), c.sampleRate);
            const data = noise.getChannelData(0);
            for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        }
        const src = c.createBufferSource();
        const filter = c.createBiquadFilter();
        const amp = c.createGain();
        src.buffer = noise;
        filter.type = 'bandpass';
        filter.frequency.value = freq;
        filter.Q.value = q;
        amp.gain.setValueAtTime(gain, t);
        amp.gain.exponentialRampToValueAtTime(0.001, t + length);
        src.connect(filter).connect(amp).connect(c.destination);
        src.start(t);
        src.stop(t + length);
    }

    const ticks = {
        madera(c, t) {
            tone(c, t, 'triangle', 950, 650, 0.22, 0.035);
            click(c, t, 1800, 2, 0.35, 0.02);
        },
        plastico(c, t) {
            click(c, t, 3200, 4, 0.7, 0.018);
        },
        metal(c, t) {
            tone(c, t, 'square', 2100, 2100, 0.06, 0.04);
            tone(c, t, 'sine', 3350, 3350, 0.1, 0.06);
        },
    };

    const lands = {
        traba(c, t) {
            click(c, t, 1200, 1.5, 0.6, 0.05);
            tone(c, t, 'sine', 190, 70, 0.5, 0.22);
            click(c, t + 0.09, 2200, 3, 0.4, 0.03);
        },
        campana(c, t) {
            tone(c, t, 'sine', 880, 880, 0.22, 1.1);
            tone(c, t, 'sine', 2112, 2112, 0.09, 0.7);
            tone(c, t, 'sine', 3520, 3520, 0.04, 0.4);
        },
        ambos(c, t) {
            lands.traba(c, t);
            lands.campana(c, t + 0.12);
        },
    };

    // Los navegadores solo dejan sonar después de un clic del usuario
    function unlock() {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        if (!ctx) ctx = new Context();
        if (ctx.state !== 'running') ctx.resume().catch(() => {});
    }

    function play(sound) {
        if (muted || !ctx || ctx.state !== 'running') return;
        sound(ctx, ctx.currentTime);
    }

    function setMuted(value) {
        muted = value;
        try { localStorage.setItem(MUTE_KEY, value ? '1' : '0'); } catch (_) { /* vale solo esta visita */ }
    }

    return {
        unlock,
        tick: () => play(ticks[TICK]),
        land: () => play(lands[LAND]),
        isMuted: () => muted,
        setMuted,
        ticks,
        lands,
    };
})();