/**
 * Game.js — Orquestador principal del juego.
 * Construye y conecta todos los sistemas, expone init() y arranca el render loop.
 */
import * as THREE      from 'three';
import { VRButton }    from 'three/addons/webxr/VRButton.js';

import { WORLD }            from './Config.js';
import { AssetLoader }      from './AssetLoader.js';
import { InputManager }     from './InputManager.js';
import { CameraRig }        from './CameraRig.js';
import { bus, EVT }         from './EventBus.js';

import { Terrain }          from '../world/Terrain.js';
import { Vegetation }       from '../world/Vegetation.js';
import { Lighting }         from '../world/Lighting.js';
import { ParticleSystem }   from '../world/ParticleSystem.js';
import { Collectibles }     from '../entities/Collectibles.js';
import { Enemies }          from '../entities/Enemies.js';
import { PlayerController } from '../player/PlayerController.js';
import { AudioSystem }      from '../audio/AudioSystem.js';
import { VRControllers }    from '../vr/VRControllers.js';
import { VRHud }            from '../vr/VRHud.js';
import { HUD }              from '../ui/HUD.js';

export class Game {
    constructor() {
        this.clock = new THREE.Clock();
        this.isVR = false;
    }

    async init() {
        // ── Renderer ────────────────────────────────────────────────────
        this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type    = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping         = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.0;
        this.renderer.outputColorSpace    = THREE.SRGBColorSpace;
        this.renderer.xr.enabled = true;
        document.getElementById('canvas-container').appendChild(this.renderer.domElement);

        const vrBtn = VRButton.createButton(this.renderer);
        document.body.appendChild(vrBtn);

        // ── Scene + cámara ──────────────────────────────────────────────
        this.scene = new THREE.Scene();
        this.scene.background = WORLD.SKY_COLOR;
        this.scene.fog = new THREE.FogExp2(WORLD.FOG_COLOR, WORLD.FOG_DENSITY);

        this.cameraRig = new CameraRig(this.renderer);

        // ── Sistemas ────────────────────────────────────────────────────
        this.assets    = new AssetLoader('../assets/');
        this.assets.registerExpected(3); // HDR + 2 texturas
        this.assets.setProgressCallback((pct, label) => {
            const bar = document.getElementById('prog');
            if (bar) bar.style.width = Math.round(pct * 100) + '%';
            const h = document.getElementById('loading-hint');
            if (h && label) h.textContent = label;
        });

        this.input  = new InputManager(this.renderer);
        this.audio  = new AudioSystem(this.assets);
        this.particles = new ParticleSystem(this.scene);

        // ── Mundo ───────────────────────────────────────────────────────
        this.terrain    = new Terrain(this.scene, this.assets);
        this.vegetation = new Vegetation(this.scene);
        this.lighting   = new Lighting(this.scene);

        // HDR (opcional)
        this.assets.loadHDR('environment.hdr', tex => {
            this.scene.background  = tex;
            this.scene.environment = tex;
        }, () => {});

        // ── Entidades ───────────────────────────────────────────────────
        this.enemies     = new Enemies(this.scene, this.particles);
        this.collectibles = new Collectibles(this.scene, this.particles);

        // ── Jugador ─────────────────────────────────────────────────────
        this.player = new PlayerController(this.scene, this.assets, this.input, this.audio, this.particles);
        await this.player.init();
        this.player.bindEnemies(this.enemies);

        // ── UI ──────────────────────────────────────────────────────────
        this.hud   = new HUD();
        this.vrHud = new VRHud(this.scene, this.renderer);

        // ── VR controllers ──────────────────────────────────────────────
        this.vrControllers = new VRControllers(this.scene, this.renderer);

        // ── Eventos ─────────────────────────────────────────────────────
        window.addEventListener('resize', () => this._onResize());
        document.addEventListener('click',    () => this.audio.init(), { once: true });
        document.addEventListener('keydown',  () => this.audio.init(), { once: true });
        document.addEventListener('mousedown', e => {
            if (e.button === 0) this.input.justPressed.add('Mouse0');
        });
        document.addEventListener('keydown', e => {
            if (e.code === 'KeyM') this.audio.toggleMute();
            if (e.code === 'KeyR') location.reload();
        });

        // ── XR session lifecycle ────────────────────────────────────────
        this.renderer.xr.addEventListener('sessionstart', () => {
            this.isVR = true;
            this.cameraRig.setEnabled(false);
            this.hud.hide();
            this.vrHud.show();
        });
        this.renderer.xr.addEventListener('sessionend', () => {
            this.isVR = false;
            this.cameraRig.setEnabled(true);
            this.hud.show();
            this.vrHud.hide();
        });

        // ── Loop principal ──────────────────────────────────────────────
        this.renderer.setAnimationLoop(() => this._tick());

        this._finishLoading();
    }

    _finishLoading() {
        const el = document.getElementById('loading');
        if (el) {
            el.style.opacity = '0';
            el.style.transition = 'opacity 0.8s';
            setTimeout(() => el.remove(), 850);
        }
    }

    _tick() {
        const dt = Math.min(this.clock.getDelta(), 0.05);
        const time = this.clock.elapsedTime;

        this.input.pollVR();

        const camAngle = this.cameraRig.getAzimuth();

        // ── Jugador ─────────────────────────────────────────────────────
        this.player.update(dt, time, camAngle, this.enemies, this.vegetation.objects, this.isVR);
        this.player.updateProjectiles(dt, this.enemies);

        // ── Enemigos: pasan el callback de daño ────────────────────────
        const camPos = this.isVR
            ? this.renderer.xr.getCamera().position
            : this.cameraRig.camera.position;
        this.enemies.update(dt, time, this.player.position, camPos, (dmg, srcPos) => {
            this.player.onDamageTaken(dmg, srcPos, time);
        });

        // ── Coleccionables ──────────────────────────────────────────────
        this.collectibles.update(dt, time, this.player.position);

        // ── Partículas & luces ──────────────────────────────────────────
        this.particles.update(dt);
        this.lighting.update(time);

        // ── Cámara ──────────────────────────────────────────────────────
        if (!this.isVR) this.cameraRig.follow(this.player.position, dt);

        // ── UI ──────────────────────────────────────────────────────────
        this.hud.update(this.player.stats);
        if (this.isVR) this.vrHud.update(this.player.stats, this.player.currentWeapon());

        // ── Render ──────────────────────────────────────────────────────
        this.renderer.render(this.scene, this.cameraRig.camera);

        this.input.endFrame();
    }

    _onResize() {
        this.cameraRig.onResize();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }
}
