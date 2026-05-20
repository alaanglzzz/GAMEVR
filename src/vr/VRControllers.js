/**
 * VRControllers.js — Maneja XR Controllers, sus modelos y rayos láser.
 */
import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';

export class VRControllers {
    constructor(scene, renderer) {
        this.scene = scene;
        this.renderer = renderer;
        this.factory = new XRControllerModelFactory();
        this.controllerLeft  = null;
        this.controllerRight = null;
        this._build();
    }

    _build() {
        // Right (idx 0 generalmente derecho en muchos navegadores)
        this.controllerRight = this.renderer.xr.getController(0);
        this.scene.add(this.controllerRight);
        const gripR = this.renderer.xr.getControllerGrip(0);
        gripR.add(this.factory.createControllerModel(gripR));
        this.scene.add(gripR);
        this._addBeam(this.controllerRight, 0xffaa33);

        this.controllerLeft  = this.renderer.xr.getController(1);
        this.scene.add(this.controllerLeft);
        const gripL = this.renderer.xr.getControllerGrip(1);
        gripL.add(this.factory.createControllerModel(gripL));
        this.scene.add(gripL);
        this._addBeam(this.controllerLeft, 0x4ac8ff);
    }

    _addBeam(controller, color) {
        const geo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0, 0, -1)
        ]);
        const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.5 });
        const line = new THREE.Line(geo, mat);
        line.scale.z = 5;
        controller.add(line);
    }
}
