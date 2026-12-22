import * as THREE from 'three';
import { dampFactor, lerpScalar } from './posePresets';

const MAX_TRAIL_SLOTS = 8;

export interface PointerTracker {
  readonly trail: readonly THREE.Vector4[];
  readonly pointerUv: THREE.Vector2;
  readonly mouseNdc: THREE.Vector2;
  readonly vel: THREE.Vector2;
  ptrX: number;
  ptrY: number;
  ptrEnergy: number;
  handleMove: (ev: PointerEvent) => void;
  step: (dt: number, reducedMotion: boolean) => void;
}

export function createPointerTracker(maxTrailCount: number): PointerTracker {
  const trailCount = Math.min(Math.max(maxTrailCount, 0), MAX_TRAIL_SLOTS);
  const trail: THREE.Vector4[] = Array.from(
    { length: MAX_TRAIL_SLOTS },
    () => new THREE.Vector4(0.5, 0.5, 0, 1),
  );
  const pointerUv = new THREE.Vector2(0.5, 0.5);
  const mouseNdc = new THREE.Vector2(0, 0);
  const vel = new THREE.Vector2(0, 0);

  let targetPtrX = 0;
  let targetPtrY = 0;
  let targetPtrUvX = 0.5;
  let targetPtrUvY = 0.5;
  let ptrUvX = 0.5;
  let ptrUvY = 0.5;
  let lastRawUvX = 0.5;
  let lastRawUvY = 0.5;
  let hasPointerSample = false;
  let targetPtrEnergy = 0;
  let targetVelX = 0;
  let targetVelY = 0;
  let trailHead = 0;
  let lastStampUvX = 0.5;
  let lastStampUvY = 0.5;
  let hasTrailStamp = false;

  const tracker: PointerTracker = {
    trail,
    pointerUv,
    mouseNdc,
    vel,
    ptrX: 0,
    ptrY: 0,
    ptrEnergy: 0,
    handleMove(ev) {
      const w = Math.max(window.innerWidth, 1);
      const h = Math.max(window.innerHeight, 1);
      const nx = ev.clientX / w;
      const ny = 1 - ev.clientY / h;

      targetPtrX = (nx - 0.5) * 2;
      targetPtrY = (ev.clientY / h - 0.5) * 2;
      targetPtrUvX = nx;
      targetPtrUvY = ny;

      if (hasPointerSample) {
        const dx = nx - lastRawUvX;
        const dy = ny - lastRawUvY;
        const dist = Math.hypot(dx, dy);
        targetPtrEnergy = Math.min(1, targetPtrEnergy + Math.min(dist * 10.5, 0.72) + 0.06);
        targetVelX = Math.max(-1.8, Math.min(1.8, dx * 28));
        targetVelY = Math.max(-1.8, Math.min(1.8, dy * 28));
      } else {
        hasPointerSample = true;
        ptrUvX = nx;
        ptrUvY = ny;
        targetPtrEnergy = 0.25;
      }
      lastRawUvX = nx;
      lastRawUvY = ny;

      if (trailCount > 0) {
        const stampDist = Math.hypot(nx - lastStampUvX, ny - lastStampUvY);
        if (!hasTrailStamp || stampDist >= 0.012) {
          const energy = Math.min(Math.max(stampDist * 14 + 0.35, 0.35), 1.0);
          trail[trailHead].set(nx, ny, energy, 0);
          trailHead = (trailHead + 1) % trailCount;
          lastStampUvX = nx;
          lastStampUvY = ny;
          hasTrailStamp = true;
        }
      }
    },
    step(dt, reducedMotion) {
      if (reducedMotion) {
        tracker.ptrX = 0;
        tracker.ptrY = 0;
        tracker.ptrEnergy = 0;
        vel.set(0, 0);
        mouseNdc.set(0, 0);
        pointerUv.set(ptrUvX, ptrUvY);
        return;
      }

      const pDamp = dampFactor(dt, 5.8);
      tracker.ptrX = lerpScalar(tracker.ptrX, targetPtrX, pDamp);
      tracker.ptrY = lerpScalar(tracker.ptrY, targetPtrY, pDamp);
      ptrUvX = lerpScalar(ptrUvX, targetPtrUvX, dampFactor(dt, 10.0));
      ptrUvY = lerpScalar(ptrUvY, targetPtrUvY, dampFactor(dt, 10.0));
      targetPtrEnergy *= Math.exp(-dt * 2.4);
      tracker.ptrEnergy = lerpScalar(tracker.ptrEnergy, targetPtrEnergy, dampFactor(dt, 12.0));

      const velDamp = dampFactor(dt, 8.5);
      vel.x = lerpScalar(vel.x, targetVelX, velDamp);
      vel.y = lerpScalar(vel.y, targetVelY, velDamp);
      targetVelX *= Math.exp(-dt * 6.5);
      targetVelY *= Math.exp(-dt * 6.5);

      const ageStep = dt * 0.92;
      const energyDecay = Math.exp(-dt * 2.2);
      for (let i = 0; i < trailCount; i++) {
        const stamp = trail[i];
        if (stamp.w >= 1) continue;
        stamp.w = Math.min(stamp.w + ageStep, 1);
        stamp.z *= energyDecay;
        if (stamp.w >= 1 || stamp.z < 0.004) {
          stamp.z = 0;
          stamp.w = 1;
        }
      }

      pointerUv.set(ptrUvX, ptrUvY);
      mouseNdc.set(tracker.ptrX, -tracker.ptrY);
    },
  };

  return tracker;
}
