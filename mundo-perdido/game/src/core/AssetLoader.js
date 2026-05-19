/**
 * AssetLoader.js — Carga centralizada de modelos, texturas, HDR y audio.
 * Maneja progreso global y fallbacks si un asset no existe.
 */
import * as THREE       from 'three';
import { FBXLoader }    from 'three/addons/loaders/FBXLoader.js';
import { RGBELoader }   from 'three/addons/loaders/RGBELoader.js';

export class AssetLoader {
    constructor(basePath = '../assets/') {
        this.base   = basePath;
        this.tex    = new THREE.TextureLoader();
        this.fbx    = new FBXLoader();
        this.rgbe   = new RGBELoader();
        this.cache  = new Map();

        this.total   = 0;
        this.loaded  = 0;
        this.onProgress = () => {};
    }

    setProgressCallback(fn) { this.onProgress = fn; }

    _tick(label) {
        this.loaded++;
        const pct = this.total > 0 ? this.loaded / this.total : 1;
        this.onProgress(pct, label);
    }

    registerExpected(n) { this.total += n; }

    // ── HDR ENVIRONMENT ───────────────────────────────────────────────────
    loadHDR(file, onLoad, onFail) {
        this.rgbe.setPath(this.base + 'hdr/').load(file,
            tex => { tex.mapping = THREE.EquirectangularReflectionMapping; this._tick('HDR'); onLoad?.(tex); },
            undefined,
            () => { this._tick('HDR (fallback)'); onFail?.(); }
        );
    }

    // ── TEXTURA con repetición ────────────────────────────────────────────
    loadTexture(path, repeat = 1) {
        if (this.cache.has(path)) return this.cache.get(path);
        const tex = this.tex.load(this.base + path,
            t => { this._tick('TEX ' + path); },
            undefined,
            () => { this._tick('TEX (fallback) ' + path); }
        );
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeat, repeat);
        tex.colorSpace = path.includes('color') || path.includes('diffuse') ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        this.cache.set(path, tex);
        return tex;
    }

    // ── FBX (modelo + animaciones) ────────────────────────────────────────
    loadFBX(file, onLoad, onFail) {
        this.fbx.load(this.base + 'models/' + file,
            obj => { this._tick('FBX ' + file); onLoad?.(obj); },
            undefined,
            () => { this._tick('FBX (fallback) ' + file); onFail?.(); }
        );
    }

    // ── AUDIO buffer ──────────────────────────────────────────────────────
    async loadAudio(ctx, file) {
        try {
            const resp = await fetch(this.base + 'sounds/' + file);
            const arr  = await resp.arrayBuffer();
            const buf  = await ctx.decodeAudioData(arr);
            this._tick('SFX ' + file);
            return buf;
        } catch {
            this._tick('SFX (fallback) ' + file);
            return null;
        }
    }
}
