/**
 * Magic.js — Orbes mágicos como proyectiles con daño en área al impactar.
 */
import * as THREE from 'three';
import { COMBAT } from '../core/Config.js';
import { dist2D } from '../utils/MathUtils.js';

export class Magic {
    constructor(scene) {
        this.scene = scene;
        this.cooldown = 0;
        this.equipped = false;
        this.orbs = [];
        this.mesh = this._buildHandOrb();
        this.mesh.visible = false;
        this.scene.add(this.mesh);
    }

    _buildHandOrb() {
        const g = new THREE.Group();
        const core = new THREE.Mesh(
            new THREE.SphereGeometry(0.12, 16, 12),
            new THREE.MeshBasicMaterial({ color: 0x80e8ff, transparent: true, opacity: 0.95 })
        );
        g.add(core);
        const glow = new THREE.Mesh(
            new THREE.SphereGeometry(0.22, 12, 8),
            new THREE.MeshBasicMaterial({ color: 0x4ac8ff, transparent: true, opacity: 0.35, depthWrite: false })
        );
        g.add(glow);
        const light = new THREE.PointLight(0x4ac8ff, 1.5, 4);
        g.add(light);
        g.userData.light = light;
        return g;
    }

    equip(eq) { this.equipped = eq; this.mesh.visible = eq; }

    cast(originPos, direction, audio, particles, mana) {
        if (!this.equipped || this.cooldown > 0 || mana < COMBAT.MAGIC.MANA_COST) return null;
        this.cooldown = COMBAT.MAGIC.COOLDOWN;
        audio.play('magic', 0.55);

        // Orbe
        const orb = new THREE.Group();
        const core = new THREE.Mesh(
            new THREE.SphereGeometry(0.18, 14, 10),
            new THREE.MeshBasicMaterial({ color: 0xaaf0ff })
        );
        const glow = new THREE.Mesh(
            new THREE.SphereGeometry(0.32, 12, 8),
            new THREE.MeshBasicMaterial({ color: 0x4ac8ff, transparent: true, opacity: 0.5, depthWrite: false })
        );
        orb.add(core); orb.add(glow);
        const light = new THREE.PointLight(0x4ac8ff, 3, 6);
        orb.add(light);

        orb.position.copy(originPos);
        this.scene.add(orb);

        this.orbs.push({
            mesh: orb,
            vel: direction.clone().multiplyScalar(COMBAT.MAGIC.PROJ_SPEED),
            life: 3.0,
            phase: 0,
        });

        particles.emit('magic', originPos.clone(), 10);
        return { manaCost: COMBAT.MAGIC.MANA_COST };
    }

    update(dt, enemies, particles, audio) {
        this.cooldown = Math.max(0, this.cooldown - dt);

        // Animar orb en mano
        if (this.equipped) {
            const sc = 1 + Math.sin(performance.now() * 0.006) * 0.15;
            this.mesh.scale.setScalar(sc);
            this.mesh.rotation.y += dt * 2;
        }

        for (let i = this.orbs.length - 1; i >= 0; i--) {
            const o = this.orbs[i];
            o.life -= dt;
            o.phase += dt;
            o.mesh.position.addScaledVector(o.vel, dt);
            o.mesh.rotation.y += dt * 5;
            o.mesh.scale.setScalar(1 + Math.sin(o.phase * 12) * 0.1);

            // ¿Colisión con enemigos? (AOE al impacto)
            let exploded = false;
            for (const e of enemies.list) {
                if (e.state === 'dead') continue;
                if (dist2D(o.mesh.position, e.group.position) < 0.8 &&
                    Math.abs(o.mesh.position.y - 1.0) < 1.5) {
                    this._explode(o.mesh.position, enemies, particles, audio);
                    exploded = true;
                    break;
                }
            }
            if (exploded || o.life <= 0 || o.mesh.position.y < 0.1) {
                if (o.life <= 0 || o.mesh.position.y < 0.1) {
                    this._explode(o.mesh.position, enemies, particles, audio);
                }
                this.scene.remove(o.mesh);
                this.orbs.splice(i, 1);
            }
        }
    }

    _explode(pos, enemies, particles, audio) {
        audio.play('hit', 0.6);
        particles.emit('magic', pos.clone(), 40);

        for (const e of enemies.list) {
            if (e.state === 'dead') continue;
            const d = dist2D(pos, e.group.position);
            if (d < COMBAT.MAGIC.AOE_RADIUS) {
                const fall = 1 - (d / COMBAT.MAGIC.AOE_RADIUS);
                const hitDir = new THREE.Vector3().subVectors(e.group.position, pos).normalize();
                enemies.damage(e, COMBAT.MAGIC.DAMAGE * fall, hitDir);
            }
        }
    }

    updatePose(playerObj) {
        if (!this.equipped) return;
        // Orbe en la palma derecha del personaje
        const offset = new THREE.Vector3(0.4, 1.1, 0.3);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), playerObj.rotation.y);
        this.mesh.position.copy(playerObj.position).add(offset);
    }

    updatePoseVR(controllerObj) {
        if (!this.equipped) return;
        const fwd = new THREE.Vector3(0, 0, -0.1).applyQuaternion(controllerObj.quaternion);
        this.mesh.position.copy(controllerObj.position).add(fwd);
    }
}
