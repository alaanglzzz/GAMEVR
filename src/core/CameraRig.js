/**
 * CameraRig.js — Cámara tercera persona con OrbitControls.
 * Target sigue al jugador con suavizado.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class CameraRig {
    constructor(renderer) {
        this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 350);
        this.camera.position.set(0, 4, 9);

        this.controls = new OrbitControls(this.camera, renderer.domElement);
        this.controls.enablePan    = false;
        this.controls.enableZoom   = true;
        this.controls.minDistance  = 3.5;
        this.controls.maxDistance  = 14;
        this.controls.maxPolarAngle = Math.PI * 0.49;
        this.controls.minPolarAngle = 0.2;
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.09;
        this.controls.rotateSpeed = 0.75;
        this.controls.target.set(0, 1.4, 0);
    }

    getAzimuth() { return this.controls.getAzimuthalAngle(); }

    follow(targetPos, dt) {
        const t = new THREE.Vector3(targetPos.x, targetPos.y + 1.4, targetPos.z);
        this.controls.target.lerp(t, Math.min(1, 9 * dt));
        this.controls.update();
    }

    setEnabled(b) { this.controls.enabled = b; }

    onResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
    }
}
