/* Shared by the game and the headless driving checks. Units are world pixels / seconds. */
(function (root) {
  'use strict';
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const approach = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
  // Defaults preserve the original car. The same schema drives the tuning panel and saved setups.
  const TUNING_PARAMETERS = Object.freeze([
    { key: 'grip', group: 'Tires & sliding', label: 'Normal grip', hint: 'Higher catches a slide faster when you ease off.', value: 7.5, min: .5, max: 15, step: .1 },
    { key: 'driftGrip', group: 'Tires & sliding', label: 'Drift grip', hint: 'Lower keeps more sideways momentum under throttle.', value: 2.65, min: .15, max: 10, step: .05 },
    { key: 'driftOnset', group: 'Tires & sliding', label: 'Drift onset speed', hint: 'Lower lets power-on slides start at slower speeds.', value: 1, min: 0, max: 2.5, step: .05, unit: '×' },
    { key: 'driftOversteer', group: 'Tires & sliding', label: 'Drift rotation', hint: 'Higher swings the nose into a slide more strongly.', value: 1.16, min: .5, max: 2.5, step: .01, unit: '×' },
    { key: 'steering', group: 'Steering', label: 'Steering strength', hint: 'Higher gives tighter turns at the same speed.', value: 1, min: .3, max: 2, step: .05, unit: '×' },
    { key: 'steerResponse', group: 'Steering', label: 'Steering response', hint: 'Higher makes the front wheels react more quickly.', value: 9, min: 1, max: 24, step: .5 },
    { key: 'rotationResponse', group: 'Steering', label: 'Rotation response', hint: 'Lower lets body rotation build and settle more slowly.', value: 1, min: .2, max: 3, step: .05, unit: '×' },
    { key: 'speedSteering', group: 'Steering', label: 'High-speed steering reduction', hint: 'Lower preserves more steering at high speed. Zero disables reduction.', value: 1, min: 0, max: 3, step: .05, unit: '×' },
    { key: 'handbrakeGrip', group: 'Handbrake', label: 'Handbrake grip', hint: 'Lower makes the rear slide more freely while held.', value: 1.1, min: .05, max: 6, step: .05 },
    { key: 'handbrakeDrag', group: 'Handbrake', label: 'Handbrake slowdown', hint: 'Lower keeps more forward speed while held.', value: 1, min: 0, max: 4, step: .05 },
    { key: 'handbrakeOversteer', group: 'Handbrake', label: 'Handbrake rotation', hint: 'Higher rotates the car more strongly while held.', value: 1.65, min: .5, max: 3, step: .05, unit: '×' },
    { key: 'power', group: 'Power & braking', label: 'Engine power', hint: 'Higher accelerates faster and sustains a slide more easily.', value: 1, min: .2, max: 2.5, step: .05, unit: '×' },
    { key: 'drag', group: 'Power & braking', label: 'Rolling resistance', hint: 'Lower lets the car coast farther after you lift off.', value: .38, min: 0, max: 2, step: .02 },
    { key: 'brakePower', group: 'Power & braking', label: 'Brake strength', hint: 'Higher sheds speed faster before reversing.', value: 1, min: .2, max: 2.5, step: .05, unit: '×' }
  ].map(parameter => Object.freeze(parameter)));
  const DEFAULT_TUNING = Object.freeze(Object.fromEntries(TUNING_PARAMETERS.map(p => [p.key, p.value])));
  function normalizeTuning(values) {
    return Object.fromEntries(TUNING_PARAMETERS.map(p => {
      const value = values && values[p.key];
      return [p.key, typeof value === 'number' && Number.isFinite(value)
        ? Number(clamp(value, p.min, p.max).toFixed(2)) : p.value];
    }));
  }
  function createCar(x, y, angle) {
    return { x, y, angle, vx: 0, vy: 0, yaw: 0, steer: 0, speed: 0, forward: 0, slip: 0, sliding: false, impact: 0 };
  }
  function step(car, input, dt, onRoad = true, tuning = DEFAULT_TUNING) {
    const fwdX = Math.cos(car.angle), fwdY = Math.sin(car.angle);
    let forward = car.vx * fwdX + car.vy * fwdY;
    let lateral = -car.vx * fwdY + car.vy * fwdX;
    const speed = Math.hypot(car.vx, car.vy);
    const steering = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    car.steer = approach(car.steer, steering, tuning.steerResponse, dt);
    const sliding = onRoad && speed > 105 * tuning.driftOnset && Math.abs(car.steer) > .18 && input.throttle;
    const grip = !onRoad ? 3.9 : input.handbrake && speed > 35 ? tuning.handbrakeGrip : sliding ? tuning.driftGrip : tuning.grip;
    lateral *= Math.exp(-grip * dt);

    let force = 0;
    if (input.throttle) force += forward < -8 ? 430 * tuning.brakePower : 250 * tuning.power;
    if (input.brake) force -= forward > 8 ? 460 * tuning.brakePower : 140;
    forward += force * dt;
    forward *= Math.exp(-((onRoad ? tuning.drag : 1.7) + Math.abs(forward) * .0012) * dt);
    if (input.handbrake) forward *= Math.exp(-tuning.handbrakeDrag * dt);
    forward = clamp(forward, -125, 420);
    if (!input.throttle && !input.brake && Math.abs(forward) < 2) forward = 0;

    const turn = car.steer * .60 * tuning.steering / (1 + Math.abs(forward) / 650 * tuning.speedSteering);
    const oversteer = input.handbrake ? tuning.handbrakeOversteer : sliding ? tuning.driftOversteer : 1;
    const targetYaw = forward / 104 * Math.tan(turn) * oversteer;
    car.yaw = approach(car.yaw, targetYaw, (input.handbrake ? 5 : 7) * tuning.rotationResponse, dt);
    car.angle += car.yaw * dt;
    car.angle = Math.atan2(Math.sin(car.angle), Math.cos(car.angle));
    // Keep momentum in world space while the chassis rotates into the corner.
    car.vx = fwdX * forward - fwdY * lateral;
    car.vy = fwdY * forward + fwdX * lateral;
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    car.forward = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
    car.speed = Math.hypot(car.vx, car.vy);
    car.slip = Math.atan2(-car.vx * Math.sin(car.angle) + car.vy * Math.cos(car.angle), Math.abs(car.forward) + 10);
    car.sliding = car.speed > 48 && (Math.abs(car.slip) > .18 || !!input.handbrake);
    car.impact = Math.max(0, car.impact - dt * 3);
  }
  function collide(car, obstacles, bounds) {
    // Two circles approximate the body, so corners and the nose both make contact.
    let impact = 0;
    for (const offset of [-11, 11]) {
      let x = car.x + Math.cos(car.angle) * offset;
      let y = car.y + Math.sin(car.angle) * offset;
      const radius = 13;
      for (const o of obstacles) {
        let nx, ny, penetration;
        if (o.radius) {
          const dx = x - o.x, dy = y - o.y, distance = Math.hypot(dx, dy);
          penetration = radius + o.radius - distance;
          if (penetration <= 0) continue;
          nx = distance > .001 ? dx / distance : 1;
          ny = distance > .001 ? dy / distance : 0;
        } else {
          const closestX = clamp(x, o.x, o.x + o.w), closestY = clamp(y, o.y, o.y + o.h);
          const dx = x - closestX, dy = y - closestY, distance = Math.hypot(dx, dy);
          if (distance >= radius) continue;
          if (distance > .001) { nx = dx / distance; ny = dy / distance; penetration = radius - distance; }
          else {
            const sides = [x - o.x, o.x + o.w - x, y - o.y, o.y + o.h - y];
            const side = sides.indexOf(Math.min(...sides));
            nx = side === 0 ? -1 : side === 1 ? 1 : 0;
            ny = side === 2 ? -1 : side === 3 ? 1 : 0;
            penetration = radius + sides[side];
          }
        }
        car.x += nx * penetration; car.y += ny * penetration;
        x += nx * penetration; y += ny * penetration;
        const normalSpeed = car.vx * nx + car.vy * ny;
        if (normalSpeed < 0) {
          impact = Math.max(impact, -normalSpeed);
          car.vx -= nx * normalSpeed * 1.22; car.vy -= ny * normalSpeed * 1.22;
          car.vx *= .82; car.vy *= .82; car.yaw *= .65;
        }
      }
    }
    if (bounds) {
      const x = clamp(car.x, 28, bounds.w - 28), y = clamp(car.y, 28, bounds.h - 28);
      if (x !== car.x) { car.vx *= -.25; car.x = x; }
      if (y !== car.y) { car.vy *= -.25; car.y = y; }
    }
    car.speed = Math.hypot(car.vx, car.vy);
    if (impact > 30) car.impact = Math.min(1, impact / 200);
    return impact;
  }
  root.DriftPhysics = { createCar, step, collide, clamp, approach, TUNING_PARAMETERS, DEFAULT_TUNING, normalizeTuning };
})(typeof window !== 'undefined' ? window : globalThis);
