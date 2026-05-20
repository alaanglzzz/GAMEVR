/**
 * AudioSystem.js — Web Audio con buffers cacheados, música y SFX espacial.
 */
export class AudioSystem {
    constructor(assetLoader) {
        this.assets = assetLoader;
        this.ctx = null;
        this.buffers = {};
        this.musicNode = null;
        this.masterGain = null;
        this.musicGain  = null;
        this.sfxGain    = null;
        this.muted = false;
    }

    /** Inicializa (debe llamarse tras interacción de usuario) */
    async init() {
        if (this.ctx) return;
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();

        this.masterGain = this.ctx.createGain(); this.masterGain.gain.value = 1.0;
        this.musicGain  = this.ctx.createGain(); this.musicGain.gain.value  = 0.22;
        this.sfxGain    = this.ctx.createGain(); this.sfxGain.gain.value    = 0.85;

        this.musicGain.connect(this.masterGain);
        this.sfxGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);

        // Cargar SFX en paralelo
        const sfxFiles = {
            music:     'music.mp3',
            footstep:  'footstep.mp3',
            jump:      'jump.mp3',
            land:      'land.mp3',
            collide:   'collide.mp3',
            sword:     'sword.mp3',
            bow:       'bow.mp3',
            magic:     'magic.mp3',
            hit:       'hit.mp3',
            enemyHurt: 'enemy_hurt.mp3',
            enemyDie:  'enemy_die.mp3',
            pickup:    'pickup.mp3',
            levelUp:   'level_up.mp3',
            hurt:      'hurt.mp3',
        };

        const promises = Object.entries(sfxFiles).map(async ([k, f]) => {
            const buf = await this.assets.loadAudio(this.ctx, f);
            if (buf) this.buffers[k] = buf;
        });
        await Promise.all(promises);

        if (this.buffers.music) {
            this.musicNode = this.ctx.createBufferSource();
            this.musicNode.buffer = this.buffers.music;
            this.musicNode.loop = true;
            this.musicNode.connect(this.musicGain);
            this.musicNode.start();
        }
    }

    play(name, vol = 1) {
        if (!this.ctx || !this.buffers[name]) return;
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers[name];
        const g = this.ctx.createGain(); g.gain.value = vol;
        src.connect(g).connect(this.sfxGain);
        src.start();
    }

    /** Sonido posicional simple: atenúa por distancia al listener */
    playAt(name, position, listenerPos, vol = 1, maxDist = 20) {
        const dx = position.x - listenerPos.x;
        const dz = position.z - listenerPos.z;
        const d  = Math.sqrt(dx*dx + dz*dz);
        const att = Math.max(0, 1 - d / maxDist);
        if (att <= 0) return;
        this.play(name, vol * att);
    }

    toggleMute() {
        this.muted = !this.muted;
        if (this.masterGain) this.masterGain.gain.value = this.muted ? 0 : 1;
    }
}
