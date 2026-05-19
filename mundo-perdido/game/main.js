/**
 * main.js — Punto de entrada. Solo instancia y arranca el juego.
 *
 *  ┌─────────────────────────────────────────────────────────────────────┐
 *  │  MUNDO PERDIDO — VR EXPLORER                                        │
 *  │  Three.js r169  ·  WebXR  ·  Meta Quest 3                           │
 *  │                                                                     │
 *  │  Arquitectura modular:                                              │
 *  │    src/core/         → Game, Config, InputManager, AssetLoader      │
 *  │    src/world/        → Terreno, vegetación, luces, partículas       │
 *  │    src/entities/     → Enemigos, coleccionables                     │
 *  │    src/player/       → Personaje, stats, controlador                │
 *  │    src/combat/       → Espada, arco, magia                          │
 *  │    src/ui/           → HUD                                          │
 *  │    src/vr/           → Controllers, HUD VR                          │
 *  │    src/audio/        → AudioSystem                                  │
 *  │    src/utils/        → MathUtils                                    │
 *  └─────────────────────────────────────────────────────────────────────┘
 */
import { Game } from './src/core/Game.js';

const game = new Game();
game.init().catch(err => {
    console.error('Error al iniciar Mundo Perdido:', err);
    const hint = document.getElementById('loading-hint');
    if (hint) hint.textContent = 'Error: ' + err.message;
});

// Exponer para debug en consola
window.game = game;
