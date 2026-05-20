/**
 * PlayerCharacter.js — Carga FBX de Mixamo o construye fallback.
 * Maneja animaciones: idle, walk, run, jump, dance, attack.
 */
import * as THREE from 'three';

export class PlayerCharacter {
    constructor(scene, assetLoader) {
        this.scene = scene;
        this.assets = assetLoader;

        this.group = new THREE.Group();
        this.scene.add(this.group);

        this.mixer = null;
        this.actions = {};         // { idle, walk, run, jump, dance, attack }
        this.currentAction = null;
        this.currentName = '';
        this._procTime = 0;
        this._isProcedural = false;
        this._procParts = null;
    }

    async load() {
        return new Promise(resolve => {
            this.assets.loadFBX('character.fbx',
                fbx => this._setupFBX(fbx, resolve),
                ()  => { this._buildFallback(); resolve(); }
            );
        });
    }

    _setupFBX(fbx, done) {
        fbx.scale.setScalar(0.012);
        fbx.traverse(o => {
            o.castShadow = true;
            o.receiveShadow = true;
            if (o.isMesh && o.material) {
                const apply = m => { m.metalness = 0.05; m.roughness = 0.7; };
                Array.isArray(o.material) ? o.material.forEach(apply) : apply(o.material);
            }
        });
        this.group.add(fbx);
        this.mixer = new THREE.AnimationMixer(fbx);

        // Animación idle del propio FBX (clip 0)
        if (fbx.animations?.length) {
            this.actions.idle = this.mixer.clipAction(fbx.animations[0]);
        }

        // Solo cargamos los FBX disponibles. Jump/Attack se manejan con
        // efectos visuales del personaje base (no necesitan clip propio).
        const animFiles = {
            walk:   'Walking.fbx',
            run:    'Running.fbx',
            dance:  'Dance.fbx',
        };

        const tasks = Object.entries(animFiles).map(([name, file]) => new Promise(res => {
            this.assets.loadFBX(file, animFBX => {
                if (animFBX.animations?.length) {
                    const clip = animFBX.animations[0];
                    clip.name = name;
                    const act = this.mixer.clipAction(clip);
                    if (name === 'jump' || name === 'attack') {
                        act.setLoop(THREE.LoopOnce);
                        act.clampWhenFinished = true;
                    }
                    this.actions[name] = act;
                }
                res();
            }, () => res());
        }));

        Promise.all(tasks).then(() => {
            this.play('idle');
            done?.();
        });
    }

    _buildFallback() {
        this._isProcedural = true;
        const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4060a8, roughness: 0.6 });
        const armorMat = new THREE.MeshStandardMaterial({ color: 0x8a6a30, roughness: 0.4, metalness: 0.6 });
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xe8c0a0, roughness: 0.7 });
        const hairMat = new THREE.MeshStandardMaterial({ color: 0x3a2818, roughness: 0.9 });
        const bootMat = new THREE.MeshStandardMaterial({ color: 0x2a1a0a });

        const parts = {};

        // Torso con armadura
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.6, 10), armorMat);
        torso.position.y = 1.0; torso.castShadow = true; this.group.add(torso);
        parts.torso = torso;

        // Cinturón
        const belt = new THREE.Mesh(
            new THREE.CylinderGeometry(0.27, 0.27, 0.08, 10),
            new THREE.MeshStandardMaterial({ color: 0x3a2010 })
        );
        belt.position.y = 0.72; this.group.add(belt);

        // Hombrera
        [-1, 1].forEach(s => {
            const pad = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6, 0, Math.PI), armorMat);
            pad.position.set(s * 0.27, 1.2, 0);
            pad.rotation.z = s * Math.PI / 2;
            pad.castShadow = true;
            this.group.add(pad);
        });

        // Cabeza
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), skinMat);
        head.position.y = 1.55; head.castShadow = true; this.group.add(head);
        parts.head = head;

        // Pelo
        const hair = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 8), hairMat);
        hair.position.y = 1.62; hair.scale.y = 0.7;
        hair.castShadow = true; this.group.add(hair);

        // Ojos
        [-1, 1].forEach(s => {
            const eye = new THREE.Mesh(
                new THREE.SphereGeometry(0.025, 6, 4),
                new THREE.MeshBasicMaterial({ color: 0x101820 })
            );
            eye.position.set(s * 0.07, 1.55, 0.19);
            this.group.add(eye);
        });

        // Piernas
        [-1, 1].forEach(s => {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.55, 7), bodyMat);
            leg.position.set(s * 0.12, 0.42, 0); leg.castShadow = true; this.group.add(leg);
            parts['leg' + s] = leg;
            // Bota
            const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.24), bootMat);
            boot.position.set(s * 0.12, 0.1, 0.03); boot.castShadow = true; this.group.add(boot);
            parts['boot' + s] = boot;
        });

        // Brazos
        [-1, 1].forEach(s => {
            const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.5, 7), bodyMat);
            arm.position.set(s * 0.33, 0.95, 0); arm.rotation.z = -s * 0.2;
            arm.castShadow = true; this.group.add(arm);
            parts['arm' + s] = arm;
        });

        // Cabello / penacho
        parts.headBase = 1.55;
        parts.torsoBase = 1.0;
        this._procParts = parts;
    }

   play(name) {
    if (this.currentName === name) return;

    const next = this.actions[name];

    if (!next && !this._isProcedural) return;

    // Reinicia tiempo procedural al cambiar de animación
    this._procTime = 0;

    if (this.currentAction && this.currentAction.isRunning?.()) {
        this.currentAction.fadeOut(0.15);
    }

    if (next) {
        next.reset();
        next.enabled = true;
        next.setEffectiveTimeScale(1);
        next.setEffectiveWeight(1);
        next.fadeIn(0.15).play();
        this.currentAction = next;
    }

    this.currentName = name;
}
    setPosition(v) { this.group.position.copy(v); }
    setRotationY(a) { this.group.rotation.y = a; }

    update(dt) {
        if (this.mixer) this.mixer.update(dt);
        if (this._isProcedural) this._updateProcedural(dt);
    }

    _updateProcedural(dt) {
        this._procTime += dt;
        const t = this._procTime;
        const parts = this._procParts;
        if (!parts) return;

        const name = this.currentName;

        if (name === 'walk' || name === 'run') {
            const spd = name === 'run' ? 9 : 5.5;
            const amp = name === 'run' ? 0.7 : 0.45;
            const bob = Math.abs(Math.sin(t * spd)) * 0.05;
            parts.torso.position.y = parts.torsoBase + bob;
            parts.head.position.y  = parts.headBase  + bob;

            parts['arm-1'].rotation.x =  Math.sin(t * spd) * amp;
            parts['arm1'].rotation.x  = -Math.sin(t * spd) * amp;
            parts['leg-1'].rotation.x = -Math.sin(t * spd) * amp * 0.8;
            parts['leg1'].rotation.x  =  Math.sin(t * spd) * amp * 0.8;
        } else if (name === 'dance') {
            const a = Math.sin(t * 6) * 0.5;
            parts['arm-1'].rotation.z = -0.2 - a;
            parts['arm1'].rotation.z  =  0.2 + a;
            parts['arm-1'].rotation.x = -1.0;
            parts['arm1'].rotation.x  = -1.0;
            parts.head.rotation.y     = Math.sin(t * 5) * 0.6;
            const bob = Math.abs(Math.sin(t * 6)) * 0.1;
            parts.torso.position.y = parts.torsoBase + bob;
            parts.head.position.y  = parts.headBase  + bob;
        } else if (name === 'attack') {
            const k = Math.min(1, t % 0.5 / 0.5);
            parts['arm1'].rotation.x = -Math.sin(k * Math.PI) * 2.5;
        } else if (name === 'jump') {
            parts['arm-1'].rotation.x = -0.8;
            parts['arm1'].rotation.x  = -0.8;
            parts['leg-1'].rotation.x = -0.3;
            parts['leg1'].rotation.x  = -0.3;
        } else {
            // idle: respiración leve
            const bob = Math.sin(t * 1.5) * 0.015;
            parts.torso.position.y = parts.torsoBase + bob;
            parts.head.position.y  = parts.headBase  + bob;
            parts['arm-1'].rotation.x = 0; parts['arm1'].rotation.x = 0;
            parts['leg-1'].rotation.x = 0; parts['leg1'].rotation.x = 0;
            parts['arm-1'].rotation.z = -0.2; parts['arm1'].rotation.z = 0.2;
            parts.head.rotation.y = 0;
        }
    }
}
