import assert from "node:assert/strict";
import { mock, test } from "node:test";

let effect;
let detector;

mock.module("react", {
  namedExports: {
    useEffect: (callback) => {
      effect = callback;
    },
    useRef: (value) => ({ current: value }),
    useState: (value) => [value, () => {}],
  },
});
mock.module("@mediapipe/tasks-vision", {
  namedExports: {
    FilesetResolver: { forVisionTasks: async () => ({}) },
    HandLandmarker: { createFromOptions: async () => detector },
  },
});

const { useHandTracking } = await import("../utils/useHandTracking.js");

function makeHand({ gesture = "pinch", x = 0, y = 0, tipX = 0 } = {}) {
  const points = [
    [0.5, 0.72], [0.46, 0.65], [0.44, 0.6], [0.4, 0.51], [0.36, 0.38],
    [0.44, 0.53], [0.44, 0.41], [0.44, 0.34], [0.44, 0.27],
    [0.5, 0.5], [0.5, 0.37], [0.5, 0.3], [0.5, 0.23],
    [0.55, 0.53], [0.55, 0.4], [0.55, 0.34], [0.55, 0.28],
    [0.6, 0.55], [0.6, 0.44], [0.6, 0.4], [0.6, 0.35],
  ];

  if (gesture === "pinch") points[4] = [0.45, 0.275];
  if (gesture === "point") {
    points[12] = [0.5, 0.66];
    points[16] = [0.55, 0.65];
    points[20] = [0.6, 0.64];
  }
  points[8][0] += tipX;
  return points.map(([px, py]) => ({ x: px + x, y: py + y }));
}

async function createHarness(t) {
  const names = ["window", "navigator", "performance", "requestAnimationFrame", "cancelAnimationFrame"];
  const originals = new Map(names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const setGlobal = (name, value) =>
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });

  let now = 1000;
  let nextId = 0;
  let hands = [];
  let detections = 0;
  let constraints;
  const callbacks = new Map();
  const video = {
    readyState: 4,
    videoWidth: 320,
    videoHeight: 240,
    currentTime: 0,
    play: async () => {},
    pause: () => {},
  };
  detector = {
    detectForVideo: () => {
      detections += 1;
      return { landmarks: hands };
    },
    close: () => {},
  };

  setGlobal("window", {});
  setGlobal("navigator", {
    mediaDevices: {
      getUserMedia: async (requested) => {
        constraints = requested;
        return { getTracks: () => [{ stop: () => {} }] };
      },
    },
  });
  setGlobal("performance", { now: () => now });
  setGlobal("requestAnimationFrame", (callback) => {
    const id = ++nextId;
    callbacks.set(id, callback);
    return id;
  });
  setGlobal("cancelAnimationFrame", (id) => callbacks.delete(id));

  const result = useHandTracking(true);
  result.videoRef.current = video;
  const cleanup = effect();
  t.after(() => {
    cleanup();
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });

  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(callbacks.size, 1, "the camera loop should start");

  return {
    hand: result.handRef.current,
    get constraints() { return constraints; },
    get detections() { return detections; },
    frame(nextHands, { dt = 1000 / 60, newVideoFrame = true } = {}) {
      hands = nextHands;
      now += dt;
      if (newVideoFrame) video.currentTime += dt / 1000;
      const [id, callback] = callbacks.entries().next().value;
      callbacks.delete(id);
      callback(now);
    },
  };
}

test("requests 320x240 at 60 fps and only infers new video frames", async (t) => {
  const harness = await createHarness(t);
  assert.deepEqual(harness.constraints.video.width, { ideal: 320 });
  assert.deepEqual(harness.constraints.video.height, { ideal: 240 });
  assert.equal(harness.constraints.video.frameRate.ideal, 60);
  assert.equal(harness.constraints.video.frameRate.max, 60);

  harness.frame([makeHand()]);
  harness.frame([makeHand()], { newVideoFrame: false });
  harness.frame([makeHand()], { newVideoFrame: false });
  assert.equal(harness.detections, 1);
  harness.frame([makeHand()]);
  assert.equal(harness.detections, 2);
});

test("deadzone suppresses webcam jitter without losing slow deliberate motion", async (t) => {
  const harness = await createHarness(t);
  const { hand } = harness;
  harness.frame([makeHand()]);
  assert.equal(hand.isPinching, true);

  for (let i = 0; i < 120; i++) {
    const jitter = i % 2 === 0 ? 0.003 : -0.003;
    harness.frame([makeHand({ x: jitter, y: -jitter })]);
    assert.equal(hand.deltaX, 0);
    assert.equal(hand.deltaY, 0);
  }

  let totalDelta = 0;
  for (let i = 1; i <= 90; i++) {
    harness.frame([makeHand({ x: i * 0.0007 })]);
    totalDelta += hand.deltaX;
    hand.deltaX = 0;
    hand.deltaY = 0;
  }
  assert.ok(totalDelta > 0.04, `slow motion should accumulate, got ${totalDelta}`);
});

test("movement deltas cross the 0.0018 deadzone on each axis", async (t) => {
  const harness = await createHarness(t);
  const { hand } = harness;
  harness.frame([makeHand()]);
  const anchorX = hand.x;
  const anchorY = hand.y;
  let crossed = false;

  for (let i = 1; i <= 200; i++) {
    harness.frame([makeHand({ x: i * 0.00005, y: -i * 0.00005 })]);
    const dx = hand.x - anchorX;
    const dy = hand.y - anchorY;
    if (dx <= 0.0018 && Math.abs(dy) <= 0.0018) {
      assert.equal(hand.deltaX, 0);
      assert.equal(hand.deltaY, 0);
    } else {
      assert.ok(dx > 0.0018 && dx < 0.0019);
      assert.ok(Math.abs(dy) > 0.0018 && Math.abs(dy) < 0.0019);
      assert.ok(Math.abs(hand.deltaX - dx) < 1e-12);
      assert.ok(Math.abs(hand.deltaY - dy) < 1e-12);
      crossed = true;
      break;
    }
  }
  assert.equal(crossed, true);
});

test("the position filter responds rapidly to a fast hand movement", async (t) => {
  const harness = await createHarness(t);
  harness.frame([makeHand()]);
  const initialX = harness.hand.x;
  harness.frame([makeHand({ x: 0.2 })]);
  const response = harness.hand.x - initialX;
  assert.ok(response > 0.15 && response < 0.2, `unexpected first-frame response ${response}`);
});

test("the pointing filter stabilizes dwell and responds to a fast finger movement", async (t) => {
  const harness = await createHarness(t);
  const { hand } = harness;
  harness.frame([makeHand({ gesture: "point" })]);
  assert.equal(hand.isPointing, true);
  const initialX = hand.pointerX;

  for (let i = 0; i < 120; i++) {
    const jitter = i % 2 === 0 ? 0.004 : -0.004;
    harness.frame([makeHand({ gesture: "point", tipX: jitter })]);
    assert.ok(Math.abs(hand.pointerX - initialX) < 0.0018);
  }
  assert.equal(hand.selectTriggered, true);

  harness.frame([makeHand({ gesture: "point", tipX: 0.15 })]);
  assert.ok(hand.pointerX - initialX > 0.1);
});

test("switching from two hands to one resets the motion anchor", async (t) => {
  const harness = await createHarness(t);
  harness.frame([makeHand({ x: -0.15 }), makeHand({ x: 0.15 })]);
  assert.equal(harness.hand.twoHandActive, true);
  harness.frame([makeHand({ x: -0.15 })]);
  assert.equal(harness.hand.isPinching, true);
  assert.equal(harness.hand.deltaX, 0);
  assert.equal(harness.hand.deltaY, 0);

  for (let i = 0; i < 5; i++) harness.frame([]);
  assert.equal(harness.hand.detected, false);
  harness.frame([makeHand({ x: 0.15 })]);
  assert.equal(harness.hand.deltaX, 0);
  assert.equal(harness.hand.deltaY, 0);
});

for (const fps of [30, 60]) {
  test(`swipe detection uses hand velocity at ${fps} fps`, async (t) => {
    const harness = await createHarness(t);
    const dt = 1000 / fps;
    harness.frame([makeHand({ gesture: "open" })], { dt });
    harness.frame([makeHand({ gesture: "open", x: -1 / fps })], { dt });
    assert.equal(harness.hand.swipeDirection, 0);
    harness.frame([makeHand({ gesture: "open", x: -2.8 / fps })], { dt });
    assert.equal(harness.hand.swipeDirection, 1);
  });
}
