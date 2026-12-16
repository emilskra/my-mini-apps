const { test } = require('node:test');
const assert = require('node:assert/strict');
require('./physics.js');
const { createCar, step, collide, DEFAULT_TUNING, TUNING_PARAMETERS, normalizeTuning } = globalThis.DriftPhysics;

function drive(car, input, seconds, onRoad = true, hz = 120, tuning = DEFAULT_TUNING) {
  for (let i = 0; i < Math.round(seconds * hz); i++) step(car, input, 1 / hz, onRoad, tuning);
  return car;
}

test('the parked car stays still; throttle moves it in its facing direction', () => {
  const car = createCar(400, 700, -Math.PI / 2);
  drive(car, {}, 4);
  assert.equal(car.speed, 0);
  assert.equal(car.y, 700);
  drive(car, { throttle: true }, 2);
  assert.ok(car.y < 400);
  assert.ok(Math.abs(car.x - 400) < .001);
  assert.ok(car.forward > 200);
});

test('braking slows the car before reversing and reverse is slower than forward', () => {
  const car = drive(createCar(0, 0, 0), { throttle: true }, 3);
  const fullSpeed = car.speed;
  drive(car, { brake: true }, .2);
  assert.ok(car.forward > 0 && car.speed < fullSpeed);
  drive(car, { brake: true }, 2);
  assert.ok(car.forward < -50);
  assert.ok(car.speed < fullSpeed);
});

test('left and right steering mirror each other and cannot rotate a stationary car', () => {
  const stationary = drive(createCar(0, 0, 0), { left: true, handbrake: true }, 4);
  assert.equal(stationary.angle, 0);
  const left = drive(createCar(0, 0, 0), { throttle: true, left: true }, 2);
  const right = drive(createCar(0, 0, 0), { throttle: true, right: true }, 2);
  assert.ok(left.y < 0 && right.y > 0);
  assert.ok(Math.abs(left.x - right.x) < .001);
  assert.ok(Math.abs(left.y + right.y) < .001);
});

test('handbrake produces a stronger slide; releasing steering lets the tires recover', () => {
  const start = drive(createCar(0, 0, 0), { throttle: true }, 3);
  const corner = drive({ ...start }, { throttle: true, left: true }, 1);
  const slide = drive({ ...start }, { throttle: true, left: true, handbrake: true }, 1);
  assert.ok(Math.abs(slide.slip) > Math.abs(corner.slip) * 1.3);
  assert.equal(slide.sliding, true);
  assert.ok(slide.speed < corner.speed);
  drive(slide, { throttle: true }, 1.5);
  assert.ok(Math.abs(slide.slip) < .06);
  assert.equal(slide.sliding, false);
});

test('grass slows the car and long driving stays finite and bounded', () => {
  const paved = drive(createCar(0, 0, 0), { throttle: true }, 8);
  const grass = drive(createCar(0, 0, 0), { throttle: true }, 8, false);
  assert.ok(grass.speed < paved.speed * .6);
  drive(paved, { throttle: true, right: true, handbrake: true }, 90);
  for (const value of [paved.x, paved.y, paved.angle, paved.vx, paved.vy]) assert.ok(Number.isFinite(value));
  assert.ok(paved.speed < 500);
});

test('solid obstacles stop the car crossing their face and dissipate collision energy', () => {
  const car = createCar(300, 400, 0);
  const wall = { x: 450, y: 100, w: 60, h: 600 };
  let contact = false;
  for (let i = 0; i < 120 * 5; i++) {
    step(car, { throttle: true }, 1 / 120);
    if (collide(car, [wall], { w: 1000, h: 1000 }) > 0) contact = true;
    assert.ok(car.x + 24 <= wall.x + .01);
  }
  assert.equal(contact, true);
  assert.ok(car.speed < 10);
});

test('centered collisions with planters, trunks, and world edges never produce NaN', () => {
  for (const obstacle of [{ x: 200, y: 200, w: 100, h: 60 }, { x: 250, y: 230, radius: 30 }]) {
    const car = createCar(250, 230, 0);
    for (let i = 0; i < 10; i++) collide(car, [obstacle], { w: 1000, h: 1000 });
    assert.ok(Number.isFinite(car.x) && Number.isFinite(car.y));
    assert.ok(Math.hypot(car.x - 250, car.y - 230) > 25);
  }
  const outside = createCar(-100, 1200, 0);
  collide(outside, [], { w: 1000, h: 1000 });
  assert.ok(outside.x >= 28 && outside.y <= 972);
});

test('driving behavior is consistent across simulation step sizes', () => {
  const a = drive(createCar(0, 0, 0), { throttle: true }, 3, true, 120);
  const b = drive(createCar(0, 0, 0), { throttle: true }, 3, true, 240);
  assert.ok(Math.abs(a.x - b.x) < 2);
  assert.ok(Math.abs(a.speed - b.speed) < 1);
});

test('tuning keeps the original defaults and rejects invalid saved numbers', () => {
  const car = drive(createCar(0, 0, 0), { throttle: true }, 3);
  assert.ok(Math.abs(car.x - 645.0271110552272) < .00001);
  assert.ok(Math.abs(car.speed - 308.69963256544344) < .00001);
  const normalized = normalizeTuning({ power: Infinity, driftGrip: -5, grip: '2', steering: 400, drag: null });
  assert.equal(normalized.power, DEFAULT_TUNING.power);
  assert.equal(normalized.driftGrip, .15);
  assert.equal(normalized.grip, DEFAULT_TUNING.grip);
  assert.equal(normalized.steering, 2);
  assert.equal(normalized.drag, DEFAULT_TUNING.drag);
  assert.deepEqual(normalizeTuning(null), DEFAULT_TUNING);
  assert.ok(Object.isFrozen(DEFAULT_TUNING));
});

test('lower drift grip creates a looser slide and increased power accelerates faster', () => {
  const start = drive(createCar(0, 0, 0), { throttle: true }, 3);
  const loose = drive({ ...start }, { throttle: true, left: true }, .8, true, 120, normalizeTuning({ driftGrip: .5 }));
  const grippy = drive({ ...start }, { throttle: true, left: true }, .8, true, 120, normalizeTuning({ driftGrip: 8 }));
  assert.ok(Math.abs(loose.slip) > Math.abs(grippy.slip) * 2);
  const lowPower = drive(createCar(0, 0, 0), { throttle: true }, 1, true, 120, normalizeTuning({ power: .5 }));
  const highPower = drive(createCar(0, 0, 0), { throttle: true }, 1, true, 120, normalizeTuning({ power: 2 }));
  assert.ok(highPower.speed > lowPower.speed * 2);
});

test('all exposed settings affect driving when changed during an existing run', () => {
  for (const parameter of TUNING_PARAMETERS) {
    const base = createCar(0, 0, 0);
    drive(base, { throttle: true }, 1);
    // Seed sideways motion so normal grip and handbrake grip can both be observed.
    base.vy = 65;
    const original = { ...base }, adjusted = { ...base };
    const handbrake = parameter.key.startsWith('handbrake');
    const input = { throttle: true, left: true, handbrake };
    if (parameter.key === 'grip' || parameter.key === 'drag') input.throttle = false;
    if (parameter.key === 'brakePower') { input.throttle = false; input.brake = true; }
    const tuning = normalizeTuning({ [parameter.key]: parameter.max });
    drive(original, input, .3, true, 120);
    drive(adjusted, input, .3, true, 120, tuning);
    const difference = Math.abs(original.x - adjusted.x) + Math.abs(original.y - adjusted.y) + Math.abs(original.angle - adjusted.angle);
    assert.ok(difference > .0001, `${parameter.key} must change the running car`);
  }
});

test('the tuning range stays finite even at combined extremes', () => {
  for (const boundary of ['min', 'max']) {
    const tuning = normalizeTuning(Object.fromEntries(TUNING_PARAMETERS.map(p => [p.key, p[boundary]])));
    const car = createCar(0, 0, 0);
    drive(car, { throttle: true }, 2, true, 120, tuning);
    drive(car, { throttle: true, right: true, handbrake: true }, 30, true, 120, tuning);
    for (const field of ['x', 'y', 'vx', 'vy', 'yaw', 'speed', 'slip']) assert.ok(Number.isFinite(car[field]), `${boundary}: ${field}`);
    assert.ok(car.speed < 2000);
  }
});
