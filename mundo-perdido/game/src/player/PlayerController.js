/**
 * PlayerController.js — Núcleo del jugador: movimiento, salto, giro,
 * cambio de arma, ataques, colisión con mundo y enemigos.
 */
import * as THREE from 'three';
import { PLAYER, PHYSICS, WORLD, COMBAT } from '../core/Config.js';
import { lerpAngle, clamp, dist2D } from '../utils/MathUtils.js';
import { bus, EVT } from '../core/EventBus.js';
import { PlayerStats } from './PlayerStats.js';
import { PlayerCharacter } from './PlayerCharacter.js';
import { Sword } from '../combat/Sword.js';
import { Bow }   from '../combat/Bow.js';
import { Magic } from '../combat/Magic.js';

const WEAPONS = ['sword', 'bow', 'magic'];

export class PlayerController {
    constructor(scene, assetLoader, input, audio, particles) {
        this.scene = scene;
        this.input = input;
        this.audio = audio;
        this.particles = particles;

        this.character = new PlayerCharacter(scene, assetLoader);
        this.stats     = new PlayerStats();

        this.position  = new THREE.Vector3(0, 0, 0);
        this.velocityY = 0;
        this.grounded  = true;
        this.rotation  = 0;
        this.rotTarget = 0;
        this.turnCD    = 0;
        this._wasInAir = false;
        this._footstepT = 0;

        // Armas
        this.sword = new Sword(scene);
        this.bow   = new Bow(scene);
        this.magic = new Magic(scene);
        this.weaponIndex = 0;
        this._equipWeapon(WEAPONS[0]);

        // ── eventos de pickups ──
        bus.on(EVT.ITEM_COLLECTED, ({ type, xp, health, mana, arrows }) => {
            if (xp)     this.stats.addXP(xp);
            if (health) this.stats.heal(health);
            if (mana)   this.stats.restoreMana(mana);
            if (arrows) this.stats.addArrows(arrows);
            if (type === 'gem') this.stats.addGem();
            this.audio.play('pickup', 0.7);
        });

        bus.on(EVT.ENEMY_KILLED, ({ xp }) => {
            this.stats.kills++;
            this.stats.addXP(xp);
        });

        bus.on(EVT.PLAYER_LEVELED, () => {
            this.audio.play('levelUp', 0.8);
            this.particles.emit('heal', this.position.clone().setY(1.2), 40);
        });
    }

    async init() {
        await this.character.load();
    }

    _equipWeapon(name) {
        this.sword.equip(name === 'sword');
        this.bow.equip(name === 'bow');
        this.magic.equip(name === 'magic');
        bus.emit(EVT.WEAPON_SWITCHED, { weapon: name });
    }

    switchWeapon(idx) {
        idx = ((idx % WEAPONS.length) + WEAPONS.length) % WEAPONS.length;
        this.weaponIndex = idx;
        this._equipWeapon(WEAPONS[idx]);
    }

    currentWeapon() { return WEAPONS[this.weaponIndex]; }

    update(dt, time, cameraAngle, enemies, worldObstacles, isVR) {
        if (!this.stats.alive) return;

        // ── INPUT ───────────────────────────────────────────────────────
        const [moveX, moveZ] = this.input.getMoveAxis();
        const running = this.input.isHeld('RUN');

        // VR joystick izquierdo
        let vrX = 0, vrZ = 0;
        if (isVR) {
            const dz = 0.18;
            vrX = Math.abs(this.input.vr.leftAxes[0]) > dz ? -this.input.vr.leftAxes[0] : 0;
            vrZ = Math.abs(this.input.vr.leftAxes[1]) > dz ? -this.input.vr.leftAxes[1] : 0;
        }
        const tX = moveX + vrX;
        const tZ = moveZ + vrZ;
        const moving = Math.abs(tX) + Math.abs(tZ) > 0.05;

        // ── Cambio de arma ──────────────────────────────────────────────
        if (this.input.justPressed.has('Digit1')) this.switchWeapon(0);
        if (this.input.justPressed.has('Digit2')) this.switchWeapon(1);
        if (this.input.justPressed.has('Digit3')) this.switchWeapon(2);
        if (isVR && this.input.vr.xJust) this.switchWeapon(this.weaponIndex + 1);

        // ── Saltar ─────────────────────────────────────────────────────
        if ((this.input.wasJustPressed('JUMP') || (isVR && this.input.vr.aJust)) && this.grounded) {
            this.velocityY = PLAYER.JUMP_FORCE;
            this.grounded = false;
            this.audio.play('jump', 0.6);
            this.character.play('jump');
        }

        // ── Bailar ─────────────────────────────────────────────────────
        if (this.input.wasJustPressed('DANCE') || (isVR && this.input.vr.bJust)) {
            this.character.play(this.character.currentName === 'dance' ? 'idle' : 'dance');
        }

        // ── Atacar (trigger derecho / click izquierdo / espada-arco-magia) ─
        const attackPressed = this.input.justPressed.has('Mouse0') ||
                              this.input.justPressed.has('KeyF') ||
                              (isVR && this.input.vr.triggerR_just);

        if (attackPressed) {
            this._performAttack(isVR);
        }

        // ── Snap turn (Q/E o joystick derecho) ─────────────────────────
        this.turnCD = Math.max(0, this.turnCD - dt);
        if (this.input.wasJustPressed('TURN_L') && this.turnCD <= 0) {
            this.rotTarget += Math.PI / 2;
            this.turnCD = 0.4;
        }
        if (this.input.justPressed.has('KeyE') && this.turnCD <= 0) {
            // KeyE compite con interact; permitimos giro derecho explícito si no se está usando para interactuar
            this.rotTarget -= Math.PI / 2;
            this.turnCD = 0.4;
        }
        if (isVR && Math.abs(this.input.vr.rightAxes[0]) > 0.7 && this.turnCD <= 0) {
            this.rotTarget -= Math.sign(this.input.vr.rightAxes[0]) * (PLAYER.SNAP_TURN_DEG * Math.PI / 180);
            this.turnCD = 0.35;
        }

        // ── MOVIMIENTO ─────────────────────────────────────────────────
        const speed = running ? PLAYER.RUN_SPEED : PLAYER.WALK_SPEED;
        let dx = 0, dz = 0;
        if (moving) {
            // En PC, dirección relativa a la cámara (azimut)
            const ang = isVR ? 0 : cameraAngle;
            const len = Math.hypot(tX, tZ);
            const nx = tX / len, nz = tZ / len;
            const cosA = Math.cos(ang), sinA = Math.sin(ang);
            dx =  nx * cosA + nz * sinA;
            dz = -nx * sinA + nz * cosA;

            const nextX = this.position.x + dx * speed * dt;
            const nextZ = this.position.z + dz * speed * dt;
            this.position.x = nextX;
            this.position.z = nextZ;

            // Apuntar personaje hacia movimiento
            const targetAngle = Math.atan2(dx, dz);
            this.rotation = lerpAngle(this.rotation, targetAngle, PLAYER.TURN_SPEED * dt);

            // Footsteps
            this._footstepT -= dt;
            if (this._footstepT <= 0 && this.grounded) {
                this.audio.play('footstep', 0.35);
                this._footstepT = running ? 0.32 : 0.5;
            }
        }
        this.rotation = lerpAngle(this.rotation, this.rotTarget + (moving ? Math.atan2(dx || 0.0001, dz || 0.0001) - this.rotation : 0), 0); // not used here

        // Aplicar rotTarget gradualmente solo cuando no se mueve
        if (!moving) {
            this.rotation = lerpAngle(this.rotation, this.rotTarget, PLAYER.TURN_SPEED * dt);
        }

        // ── Gravedad ───────────────────────────────────────────────────
        this.velocityY += PHYSICS.GRAVITY * dt;
        this.position.y += this.velocityY * dt;
        if (this.position.y <= WORLD.GROUND_Y) {
            this.position.y = WORLD.GROUND_Y;
            this.velocityY = 0;
            this.grounded = true;
        } else {
            this.grounded = false;
        }
        if (this.grounded && this._wasInAir) {
            this.audio.play('land', 0.45);
            if (this.character.currentName === 'jump') this.character.play('idle');
            this._wasInAir = false;
        }
        if (!this.grounded) this._wasInAir = true;

        // ── Colisión con obstáculos del mundo (árboles, rocas, ruinas) ─
        for (const obs of worldObstacles) {
            const d = dist2D(this.position, obs.position);
            const minD = PHYSICS.CHAR_RADIUS + obs.radius;
            if (d < minD && d > 0.001) {
                const overlap = minD - d;
                const nx = (this.position.x - obs.position.x) / d;
                const nz = (this.position.z - obs.position.z) / d;
                this.position.x += nx * overlap;
                this.position.z += nz * overlap;
            }
        }

        // ── Colisión con enemigos (no atravesar) ────────────────────────
        for (const e of enemies.list) {
            if (e.state === 'dead') continue;
            const d = dist2D(this.position, e.group.position);
            const minD = PHYSICS.CHAR_RADIUS + 0.5;
            if (d < minD && d > 0.001) {
                const overlap = minD - d;
                const nx = (this.position.x - e.group.position.x) / d;
                const nz = (this.position.z - e.group.position.z) / d;
                this.position.x += nx * overlap * 0.6;
                this.position.z += nz * overlap * 0.6;
            }
        }

        // ── Límites del mundo ──────────────────────────────────────────
        const L = WORLD.HALF_SIZE - 1.5;
        this.position.x = clamp(this.position.x, -L, L);
        this.position.z = clamp(this.position.z, -L, L);

        // ── Animación según estado ──────────────────────────────────────
        if (this.grounded && this.character.currentName !== 'dance' &&
            this.character.currentName !== 'attack') {
            if (moving) this.character.play(running ? 'run' : 'walk');
            else if (this.character.currentName !== 'jump') this.character.play('idle');
        }

        // ── Aplicar al personaje visual ────────────────────────────────
        this.character.setPosition(this.position);
        this.character.setRotationY(this.rotation);
        this.character.update(dt);

        // ── Actualizar arma ─────────────────────────────────────────────
        if (this.sword.equipped) this.sword.updatePose(this.character.group, dt);
        if (this.bow.equipped)   this.bow.updatePose(this.character.group);
        if (this.magic.equipped) this.magic.updatePose(this.character.group);

        // ── Stats ──────────────────────────────────────────────────────
        this.stats.update(dt, time);
    }

    _performAttack(isVR) {
        const w = this.currentWeapon();

        // Origen del ataque: enfrente del jugador a la altura del torso
        const fwd = new THREE.Vector3(Math.sin(this.rotation), 0, Math.cos(this.rotation));
        const origin = this.position.clone().setY(1.2).add(fwd.clone().multiplyScalar(0.6));
        const dir    = fwd.clone();

        if (w === 'sword') {
            const r = this.sword.swing(this.position, this.rotation, this._enemiesRef, this.audio, this.particles, this.stats.stamina);
            if (r) {
                this.stats.spendStamina(r.staminaCost);
                this.character.play('attack');
                setTimeout(() => {
                    if (this.character.currentName === 'attack') this.character.play('idle');
                }, 450);
            }
        } else if (w === 'bow') {
            if (this.stats.useArrow()) {
                const r = this.bow.shoot(origin, dir, this.audio, this.particles, this.stats.stamina);
                if (r) {
                    this.stats.spendStamina(r.staminaCost);
                }
            }
        } else if (w === 'magic') {
            const r = this.magic.cast(origin, dir, this.audio, this.particles, this.stats.mana);
            if (r) this.stats.spendMana(r.manaCost);
        }
    }

    /** Inyecta referencia a enemies (para que sword.swing pueda escanear) */
    bindEnemies(enemies) { this._enemiesRef = enemies; }

    updateProjectiles(dt, enemies) {
        this.bow.update(dt, enemies, this.particles, this.audio);
        this.magic.update(dt, enemies, this.particles, this.audio);
    }

    onDamageTaken(amount, sourcePos, time) {
        this.stats.damage(amount, time);
        this.audio.play('hurt', 0.5);
        this.particles.emit('blood', this.position.clone().setY(1.2), 12);
    }
}
