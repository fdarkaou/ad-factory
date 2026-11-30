import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'green-quad.py');

function ppm(width, height, paint) {
  const header = Buffer.from(`P6\n${width} ${height}\n255\n`);
  const body = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x, y);
      const i = (y * width + x) * 3;
      body[i] = r; body[i + 1] = g; body[i + 2] = b;
    }
  }
  return Buffer.concat([header, body]);
}

test('finds the corners of an upright green screen', () => {
  const image = ppm(200, 300, (x, y) => (x >= 40 && x < 160 && y >= 50 && y < 250 ? [0, 255, 0] : [30, 30, 30]));

  const run = spawnSync('python3', [script], { input: image });

  assert.equal(run.status, 0, run.stderr.toString());
  const { corners, width_over_height: ratio } = JSON.parse(run.stdout.toString());
  const flat = Object.values(corners).flat();
  const expected = [40, 50, 160, 50, 160, 250, 40, 250];
  flat.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) <= 1.5, `corner value ${value} vs ${expected[i]}`));
  assert.ok(Math.abs(ratio - 0.6) <= 0.02, `unexpected ratio ${ratio}`);
});

test('fails clearly when there is no green screen', () => {
  const image = ppm(50, 50, () => [30, 30, 30]);

  const run = spawnSync('python3', [script], { input: image });

  assert.notEqual(run.status, 0);
  const stderr = run.stderr.toString();
  assert.match(stderr, /green-quad:/);
  assert.doesNotMatch(stderr, /Traceback|ZeroDivisionError/);
});

test('fails cleanly on degenerate 1px-tall green line instead of ZeroDivisionError', () => {
  const image = ppm(80, 80, (x, y) => (y === 40 && x >= 10 && x < 70 ? [0, 255, 0] : [20, 20, 20]));

  const run = spawnSync('python3', [script], { input: image });

  assert.notEqual(run.status, 0);
  const stderr = run.stderr.toString();
  assert.match(stderr, /green-quad:/);
  assert.doesNotMatch(stderr, /Traceback|ZeroDivisionError/);
});

test('fails cleanly on degenerate collinear diagonal green line', () => {
  // Every green pixel lies on y == x, so fitted vertical and horizontal edges are parallel (a1=1, a2=1).
  const image = ppm(100, 100, (x, y) => (x === y && x >= 10 && x < 90 ? [0, 255, 0] : [20, 20, 20]));

  const run = spawnSync('python3', [script], { input: image });

  assert.notEqual(run.status, 0);
  const stderr = run.stderr.toString();
  assert.match(stderr, /green-quad:/);
  assert.doesNotMatch(stderr, /Traceback|ZeroDivisionError/);
});

test('rejects truncated PPM pixel buffer with a clear error', () => {
  const truncated = Buffer.concat([Buffer.from('P6\n100 100\n255\n'), Buffer.alloc(30)]);

  const run = spawnSync('python3', [script], { input: truncated });

  assert.notEqual(run.status, 0);
  const stderr = run.stderr.toString();
  assert.match(stderr, /green-quad: truncated PPM pixel buffer/);
  assert.doesNotMatch(stderr, /Traceback|IndexError/);
});

test('rejects empty or non-P6 input cleanly', () => {
  const run = spawnSync('python3', [script], { input: Buffer.from('P3\n2 2\n255\n0 0 0\n') });

  assert.notEqual(run.status, 0);
  const stderr = run.stderr.toString();
  assert.match(stderr, /green-quad:/);
  assert.doesNotMatch(stderr, /Traceback/);
});
