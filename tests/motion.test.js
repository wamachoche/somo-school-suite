import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clamp,
  countValue,
  easeOutCubic,
  enterProgress,
  flipFrom,
  isAppPath,
  lerp,
  parallaxOffset,
  scrambleText,
  shouldCurtain,
  swipeIntent,
  wrapIndex,
  startMotion,
  routeChanged,
} from '../src/lib/motion.js';

test('clamp, lerp and easing stay in range', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
  assert.equal(lerp(0, 10, 0.25), 2.5);
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeOutCubic(2), 1);
  assert.ok(easeOutCubic(0.5) > 0.5);
});

test('wrapIndex wraps both ways and survives an empty list', () => {
  assert.equal(wrapIndex(-1, 5), 4);
  assert.equal(wrapIndex(5, 5), 0);
  assert.equal(wrapIndex(7, 5), 2);
  assert.equal(wrapIndex(3, 0), 0);
});

test('the curtain plays between pages but not between workspace pages', () => {
  assert.equal(shouldCurtain(null, '/'), false);
  assert.equal(shouldCurtain('/', '/'), false);
  assert.equal(shouldCurtain('/', '/login'), true);
  assert.equal(shouldCurtain('/login', '/app'), true);
  assert.equal(shouldCurtain('/app', '/'), true);
  assert.equal(shouldCurtain('/app', '/app/fees'), false);
  assert.equal(shouldCurtain('/app/fees', '/app/learners'), false);
  assert.equal(isAppPath('/app'), true);
  assert.equal(isAppPath('/apple'), false);
  assert.equal(isAppPath('/app/x'), true);
});

test('section progress runs from the bottom edge to a third of the way up', () => {
  assert.equal(enterProgress(800, 800), 0);
  assert.equal(enterProgress(900, 800), 0);
  assert.equal(enterProgress(240, 800), 1);
  assert.equal(enterProgress(-500, 800), 1);
  assert.ok(enterProgress(520, 800) > 0.4 && enterProgress(520, 800) < 0.6);
  assert.equal(enterProgress(100, 0), 1);
});

test('parallax lags below the middle, leads above it, and is limited', () => {
  // Centre of the window: no shift.
  assert.equal(parallaxOffset(300, 200, 800, 0.1), -0);
  // Element below the middle moves up a little, above it moves down.
  assert.ok(parallaxOffset(700, 200, 800, 0.1) < 0);
  assert.ok(parallaxOffset(-200, 200, 800, 0.1) > 0);
  // A negative speed runs the other way.
  assert.ok(parallaxOffset(700, 200, 800, -0.1) > 0);
  assert.equal(parallaxOffset(5000, 200, 800, 0.5, 140), -140);
  assert.equal(parallaxOffset(NaN, 200, 800, 0.1), 0);
});

test('counters and scrambles end on the real text', () => {
  assert.equal(countValue(4, 0), 0);
  assert.equal(countValue(4, 1), 4);
  assert.equal(countValue(4, 5), 4);
  assert.equal(scrambleText('CBE', 1), 'CBE');
  const mid = scrambleText('Any', 0.4, () => 0);
  assert.equal(mid.length, 3);
  assert.equal(mid[0], 'A');
  assert.equal(scrambleText('a b', 0, () => 0).charAt(1), ' ');
});

test('a swipe means next, previous or close', () => {
  assert.equal(swipeIntent(-80, 4), 'next');
  assert.equal(swipeIntent(80, -4), 'prev');
  assert.equal(swipeIntent(20, 3), null);
  assert.equal(swipeIntent(5, 140), 'close');
  assert.equal(swipeIntent(5, -140), null);
  assert.equal(swipeIntent(90, 100), null);
});

test('the viewer opens from the thumbnail and ends where it started', () => {
  const thumb = { left: 100, top: 100, width: 200, height: 100 };
  const big = { left: 0, top: 0, width: 600, height: 800 };
  const f = flipFrom(thumb, big);
  assert.match(f.transform, /^translate\(-100px, -250px\) scale\(0\.333\)$/);
  assert.equal(f.clip, 'inset(250px 0px)');
  // Same shape in the same place: no movement and no crop.
  const same = flipFrom(big, big);
  assert.equal(same.transform, 'translate(0px, 0px) scale(1)');
  assert.equal(same.clip, 'inset(0px 0px)');
  assert.equal(flipFrom(thumb, { left: 0, top: 0, width: 0, height: 10 }), null);
  assert.equal(flipFrom(null, big), null);
});

test('the script is safe to load and start where there is no page', () => {
  assert.doesNotThrow(() => startMotion());
  assert.doesNotThrow(() => routeChanged('/', ''));
});
