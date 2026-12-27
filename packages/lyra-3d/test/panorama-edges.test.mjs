import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizePanoramaCamera, panoramaPoint } from '../dist/panorama/camera.js';
import { createPanoramaEngine } from '../dist/panorama/engine.js';
import { watchPanoramaVideo } from '../dist/panorama/video.js';
import { installFakeBrowser } from './fake-browser.mjs';

test('non-finite hotspot angles collapse to the origin instead of poisoning the scene with NaN', () => {
  assert.deepEqual(panoramaPoint(Number.NaN, 0), { x: 0, y: 0, z: 0 });
  assert.deepEqual(panoramaPoint(0, Number.NaN), { x: 0, y: 0, z: 0 });
  assert.deepEqual(panoramaPoint(0, 0), { x: 0, y: 0, z: -10 });
});

const mediaServices = () => ({
  inspectMedia: (source) => ({ kind: source.kind, element: source.kind === 'image' ? source.image : source.video, width: 400, height: 200 }),
  probe() {},
});

test('hotspot sizes must be finite diameters from zero to 256 pixels', () => {
  const engine = createPanoramaEngine(mediaServices());
  const source = { kind: 'image', image: { width: 4, height: 2 } };
  const angles = new Float32Array([0, 0]);
  for (const size of [-1, 257, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => engine.setData({ source, hotspotAngles: angles, hotspotSizes: new Float32Array([size]) }, 1), /hotspot size/u, String(size));
  }
  assert.throws(() => engine.setData({ source, hotspotAngles: angles, hotspotSizes: [4] }, 1), /hotspot sizes/u);
  assert.throws(() => engine.setData({ source, hotspotAngles: angles, hotspotSizes: new Float32Array(2) }, 1), /hotspot sizes/u);
  engine.setData({ source, hotspotAngles: angles, hotspotSizes: new Float32Array([256]) }, 1);
  assert.deepEqual(engine.positionOf(0), { x: 0, y: 0, z: -10 });
  engine.dispose();
});

/** A video element whose frame callbacks the test can inspect and drive. */
function scriptedVideo() {
  const native = new Map();
  const timers = new Map();
  let next = 0;
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    defaultView: {
      requestAnimationFrame() { next += 1; return next; }, cancelAnimationFrame() {},
      setTimeout(callback) { next += 1; timers.set(next, callback); return next; }, clearTimeout(id) { timers.delete(id); },
    },
  });
  const video = Object.assign(new EventTarget(), {
    paused: false, ended: false, readyState: 2, currentTime: 0, videoWidth: 400, videoHeight: 200, ownerDocument: document,
    requestVideoFrameCallback(callback) { next += 1; native.set(next, callback); return next; },
    cancelVideoFrameCallback(id) { native.delete(id); },
  });
  return { video, native, timers };
}

test('the panorama pauses video frame observation while its container is scrolled out of view', async (t) => {
  const browser = installFakeBrowser();
  const observers = [];
  class FakeObserver {
    disconnected = 0;
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe(target) { this.target = target; }
    disconnect() { this.disconnected += 1; }
  }
  browser.container.ownerDocument = { defaultView: { IntersectionObserver: FakeObserver } };
  const { video, native } = scriptedVideo();
  const engine = createPanoramaEngine(mediaServices());
  t.after(() => {
    try { engine.dispose(); } finally { browser.restore(); }
  });
  engine.setData({ source: { kind: 'video', video } }, 1);
  await engine.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
  const [observer] = observers;
  assert.equal(observers.length, 1);
  assert.equal(observer.target, browser.container, 'the container is what scrolls out of view');
  assert.equal(native.size, 1, 'a visible, playing video is being observed');
  observer.callback([{ isIntersecting: true }, { isIntersecting: false }]);
  assert.equal(native.size, 0, 'a newer offscreen report cancels the pending frame request');
  observer.callback([{ isIntersecting: false }, { isIntersecting: true }]);
  assert.equal(native.size, 1, 'a newer visible report resumes observation');
  engine.dispose();
  assert.equal(observer.disconnected, 1);
  assert.equal(native.size, 0);
  observer.callback([{ isIntersecting: true }]);
  assert.equal(native.size, 0, 'a late notification after disposal changes nothing');
});

test('repeated play events never queue a second animation frame', () => {
  const frames = new Set();
  let next = 0;
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    defaultView: {
      requestAnimationFrame() { next += 1; frames.add(next); return next; }, cancelAnimationFrame(id) { frames.delete(id); },
      setTimeout() { return 0; }, clearTimeout() {},
    },
  });
  const video = Object.assign(new EventTarget(), { paused: false, ended: false, readyState: 2, currentTime: 0 });
  const watcher = watchPanoramaVideo(video, document, () => {});
  assert.equal(frames.size, 1, 'a video without native frame callbacks is polled once per display refresh');
  video.dispatchEvent(new Event('playing'));
  video.dispatchEvent(new Event('seeked'));
  assert.equal(frames.size, 1);
  watcher.dispose();
  assert.equal(frames.size, 0);
});

test('normalizePanoramaCamera reads only own finite data descriptors without invoking getters', () => {
  let invoked = 0;
  const hostile = {};
  Object.defineProperty(hostile, 'yaw', { get() { invoked++; return 1; } });
  Object.defineProperty(hostile, 'pitch', { get() { invoked++; return 0.5; } });
  Object.defineProperty(hostile, 'fieldOfView', { get() { invoked++; return 50; } });
  const normalized = normalizePanoramaCamera(hostile);
  assert.equal(invoked, 0);
  assert.deepEqual(normalized, { yaw: 0, pitch: 0, fieldOfView: 75 });
  assert.deepEqual(normalizePanoramaCamera(null), { yaw: 0, pitch: 0, fieldOfView: 75 });
});

test('reentrant disposal during panorama setData, setStyle, and setState retains no media handles', async () => {
  const source = { kind: 'image', image: { width: 4, height: 2 } };
  const engine = createPanoramaEngine(mediaServices());
  engine.setData({
    get source() { engine.dispose(); return source; },
    hotspotAngles: new Float32Array([0, 0]),
  }, 1);
  assert.equal(engine.positionOf(0), null);

  const racing = createPanoramaEngine(mediaServices());
  assert.throws(() => {
    racing.setData({
      get source() {
        racing.setData({ source, hotspotAngles: new Float32Array([1, 0]) }, 4);
        return source;
      },
      hotspotAngles: new Float32Array([0, 0]),
    }, 1);
  }, /revision/u);
  racing.dispose();

  const browser = installFakeBrowser();
  try {
    const styleEngine = createPanoramaEngine(mediaServices());
    await styleEngine.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
    styleEngine.setStyle(new Proxy({}, { getOwnPropertyDescriptor() { styleEngine.dispose(); return undefined; } }));
    assert.equal(browser.container.children.length, 0);

    const stateEngine = createPanoramaEngine(mediaServices());
    await stateEngine.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
    stateEngine.setData({ source, hotspotAngles: new Float32Array([0, 0]) }, 1);
    stateEngine.setState({ get selected() { stateEngine.dispose(); return new Set([0]); }, dimmed: new Set(), hover: -1, focus: -1 });
    assert.equal(browser.container.children.length, 0);
  } finally {
    browser.restore();
  }
});

test('panorama mount failure releases host and atomic disposal still releases viewport when resource disposal throws', async () => {
  let callbacks;
  const calls = [];
  const failingMount = createPanoramaEngine({
    ...mediaServices(),
    viewport(_container, nextHost) { callbacks = nextHost; throw new Error('no gl'); },
  });
  await assert.rejects(failingMount.mount({}, {
    hover() { calls.push('hover'); },
    pick() { calls.push('pick'); },
    camera() { calls.push('camera'); },
    lost() { calls.push('lost'); },
  }), /no gl/u);
  callbacks.hover(0);
  callbacks.lost('error');
  assert.deepEqual(calls, []);
  failingMount.dispose();

  // Partial build() failure cleans up created GPU resources and triggers fail().
  const browser = installFakeBrowser();
  try {
    const lost = [];
    const buildFail = createPanoramaEngine(mediaServices());
    await buildFail.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost: (reason) => lost.push(reason) });
    const source = { kind: 'image', image: { width: 4, height: 2 } };
    buildFail.setData({ source, hotspotAngles: new Float32Array([0, 0]) }, 1);
    // A scene that takes no sphere ends the mount.
    const origLose = browser.gl.loseContextCalls ?? 0;
    const fakeViewport = {
      canvas: browser.canvas,
      scene: { add() { throw new Error('scene add failed'); } },
      world: { add() {} },
      pickWorld: { add() {} },
      camera: { fov: 75, updateProjectionMatrix() {} },
      width: 300,
      height: 150,
      style: { pointSize: 8, foreground: { r: 1, g: 1, b: 1, a: 1 }, muted: { r: 0.5, g: 0.5, b: 0.5, a: 1 }, accent: { r: 0, g: 0, b: 1, a: 1 }, focus: { r: 0, g: 1, b: 0, a: 1 }, palette: [{ r: 1, g: 0, b: 0, a: 1 }], forcedColors: false },
      lost: false,
      disposed: false,
      setStyle() {},
      setOrbit() {},
      invalidate() {},
      onFrame() { return () => {}; },
      resize() {},
      pickAt() { return null; },
      dispose() { this.disposed = true; },
    };
    const partial = createPanoramaEngine({ ...mediaServices(), viewport: () => fakeViewport });
    partial.setData({ source, hotspotAngles: new Float32Array([0, 0]) }, 1);
    await assert.rejects(partial.mount({}, { hover() {}, pick() {}, camera() {}, lost() {} }), /scene add failed/u);
    assert.equal(fakeViewport.disposed, true);
    // A resource that fails to leave does not keep the ones after it.
    let sphere;
    const released = [];
    Object.assign(fakeViewport, { disposed: false, scene: { add(object) { sphere ??= object; } } });
    const stuck = createPanoramaEngine({ ...mediaServices(), viewport: () => fakeViewport });
    stuck.setData({ source, hotspotAngles: new Float32Array([0, 0]) }, 1);
    await stuck.mount({}, { hover() {}, pick() {}, camera() {}, lost() {} });
    sphere.geometry.dispose = () => { throw new Error('geometry dispose failed'); };
    sphere.material.addEventListener('dispose', () => released.push('material'));
    assert.throws(() => stuck.dispose(), /geometry dispose failed/u);
    assert.deepEqual([fakeViewport.disposed, released], [true, ['material']]);
    buildFail.dispose();
    assert.ok(browser.gl.loseContextCalls > origLose);
  } finally {
    browser.restore();
  }
});

test('a camera class is copied into a plain object before the engine turns to it', async (t) => {
  const browser = installFakeBrowser();
  const engine = createPanoramaEngine(mediaServices());
  t.after(() => { try { engine.dispose(); } finally { browser.restore(); } });
  class View { get yaw() { return 1; } get pitch() { return 0.3; } get fieldOfView() { return 47; } }
  const view = new View();
  engine.setData({ source: { kind: 'image', image: { width: 4, height: 2 } }, hotspotAngles: new Float32Array([1, 0.3]) }, 1);
  await engine.mount(browser.container, { hover() {}, pick() {}, camera() {}, lost() {} });
  engine.resize(640, 480);
  const centered = () => {
    const point = engine.project(0);
    return point !== null && Math.abs(point.x - 320) < 1e-3 && Math.abs(point.y - 240) < 1e-3;
  };
  engine.setCamera(view);
  assert.equal(centered(), false, 'getters of a class are not read');
  engine.setCamera({ yaw: view.yaw, pitch: view.pitch, fieldOfView: view.fieldOfView });
  assert.equal(centered(), true);
});
