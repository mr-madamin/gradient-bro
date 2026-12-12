import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { GradientBro, formatColor, formatGradient, parseColor, parseGradient } from "../dist/index.js";

assert.equal(formatColor(parseColor("#abc"), "hex"), "#aabbcc");
assert.equal(formatColor(parseColor("rgba(255, 0, 128, 0.5)"), "rgb"), "rgba(255, 0, 128, 0.5)");
assert.equal(formatColor(parseColor("hsl(210, 100%, 50%)"), "hex"), "#0080ff");

// Valid syntaxes still parse.
assert.equal(formatColor(parseColor("rgb(100% 0% 50% / 50%)"), "rgb"), "rgba(255, 0, 128, 0.5)");
assert.equal(formatColor(parseColor("rgb(.5e3, -1, 1.5)"), "rgb"), "rgb(255, 0, 2)");
assert.equal(formatColor(parseColor("hsl(210deg 100% 50%)"), "hex"), "#0080ff");
assert.equal(formatColor(parseColor("hsl(0.5turn, 100%, 50%)"), "hex"), "#00ffff");
assert.equal(formatColor(parseColor("hsl(200grad, 100%, 50%)"), "hex"), "#00ffff");
assert.equal(formatColor(parseColor("hsl(3.14159265rad, 100%, 50%)"), "hex"), "#00ffff");
assert.equal(formatColor(parseColor("hsla(210, 100, 50, .25)"), "rgb"), "rgba(0, 128, 255, 0.25)");
assert.deepEqual(parseColor({ r: 1, g: 2, b: 3 }), { r: 1, g: 2, b: 3, a: 1 });

// Malformed channels are rejected instead of producing NaN.
for (const invalid of [
  "rgb(foo, bar, baz)",
  "rgb(12abc, 0, 0)",
  "rgb(1, 2)",
  "rgb(1, 2, 3, 4, 5)",
  "rgb(1, 2, 3, x)",
  "rgb(1, 2, 3, 50%%)",
  "rgb(1.2.3, 0, 0)",
  "hsl(abc, 100%, 50%)",
  "hsl(10px, 100%, 50%)",
  "hsl(10, nope, 50%)",
  "#12345",
  "nope"
]) {
  assert.throws(() => parseColor(invalid), Error, `expected "${invalid}" to be rejected`);
}
assert.throws(() => parseColor({ r: Number.NaN, g: 0, b: 0, a: 1 }), Error);
assert.throws(() => parseColor({ r: "1", g: 0, b: 0, a: 1 }), Error);

// Test doubles: real prototype methods over hand-written state, without rendering DOM.
const createPickerLike = () => Object.assign(Object.create(GradientBro.prototype), { options: { alpha: true } });

const hueMaxPickerLike = createPickerLike();
const hueMaxEvents = [];
Object.assign(hueMaxPickerLike, {
  mode: "color",
  color: parseColor("#ff0000"),
  hsva: { h: 0, s: 100, v: 100, a: 1 },
  sync() {},
  emit(event) {
    hueMaxEvents.push(event);
  }
});
hueMaxPickerLike.updateColor({ h: 359 });
assert.equal(formatColor(hueMaxPickerLike.color, "hsl"), "hsl(359, 100%, 50%)");
assert.notEqual(formatColor(hueMaxPickerLike.color, "hex"), "#ff0000");
assert.deepEqual(hueMaxEvents, ["change"]);

// Hue and saturation survive colors where RGB can't express them (black, white, grey).
const huePreservePickerLike = createPickerLike();
Object.assign(huePreservePickerLike, {
  options: { format: "hex", alpha: true },
  mode: "color",
  color: parseColor("#00aaff"),
  hsva: { h: 200, s: 100, v: 100, a: 1 },
  sync() {},
  emit() {}
});
huePreservePickerLike.updateColor({ v: 0 });
assert.equal(formatColor(huePreservePickerLike.color, "hex"), "#000000");
assert.equal(huePreservePickerLike.hsva.h, 200);
assert.equal(huePreservePickerLike.hsva.s, 100);
huePreservePickerLike.updateColor({ v: 100 });
assert.equal(formatColor(huePreservePickerLike.color, "hex"), "#00aaff");
huePreservePickerLike.updateColor({ s: 0 });
assert.equal(formatColor(huePreservePickerLike.color, "hex"), "#ffffff");
assert.equal(huePreservePickerLike.hsva.h, 200);
huePreservePickerLike.updateColor({ v: 0 });
huePreservePickerLike.updateColor({ h: 120 });
assert.equal(huePreservePickerLike.hsva.h, 120, "hue slider must move while the color is black");
huePreservePickerLike.setValue("#808080");
assert.equal(huePreservePickerLike.hsva.h, 120, "a grey value set from outside keeps the current hue");
assert.equal(huePreservePickerLike.hsva.v, 50.196);
huePreservePickerLike.setValue("#ff0000");
assert.equal(huePreservePickerLike.hsva.h, 0);
assert.equal(huePreservePickerLike.hsva.s, 100);

const popoverPickerLike = createPickerLike();
const popoverEvents = [];
const triggerAttributes = new Map([["aria-expanded", "false"]]);
// Popover placement: the picker measures itself against the trigger and the viewport.
const viewport = (clientWidth, clientHeight) => {
  globalThis.document = { documentElement: { clientWidth, clientHeight } };
};
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
const pickerRoot = (trigger, classes = new Set()) => ({
  hidden: true,
  classes,
  classList: {
    add: (name) => classes.add(name),
    remove: (...names) => names.forEach((name) => classes.delete(name))
  },
  // Where the default placement puts it: 8px below the trigger, left-aligned, 320 x 500.
  getBoundingClientRect: () => rect(trigger.left, trigger.bottom + 8, 320, 500)
});
const placement = (trigger, width, height) => {
  viewport(width, height);
  const picker = createPickerLike();
  const root = pickerRoot(trigger, new Set(["gb-picker--above"])); // stale class from a previous open
  Object.assign(picker, {
    options: { classPrefix: "gb", alpha: true },
    elements: { root, trigger: { getBoundingClientRect: () => trigger } }
  });
  picker.placePopover();
  return [...root.classes].sort();
};
assert.deepEqual(placement(rect(16, 16, 120, 38), 1000, 800), [], "room below and to the right");
assert.deepEqual(placement(rect(860, 16, 120, 38), 1000, 800), ["gb-picker--align-end"], "near the right edge");
assert.deepEqual(placement(rect(16, 700, 120, 38), 1000, 800), ["gb-picker--above"], "near the bottom");
assert.deepEqual(placement(rect(860, 700, 120, 38), 1000, 800), ["gb-picker--above", "gb-picker--align-end"]);
assert.deepEqual(placement(rect(16, 300, 120, 38), 1000, 600), [], "no room above either: stays below");
assert.deepEqual(placement(rect(16, 16, 120, 38), 340, 800), [], "fits a narrow viewport as is");
assert.deepEqual(placement(rect(16, 16, 200, 38), 300, 800), [], "overflows either way: left-aligned overflows less");

const popoverTrigger = rect(16, 16, 120, 38);
viewport(1000, 800);
Object.assign(popoverPickerLike, {
  options: { inline: false, alpha: true, classPrefix: "gb" },
  isOpen: false,
  elements: {
    root: pickerRoot(popoverTrigger),
    trigger: {
      getBoundingClientRect: () => popoverTrigger,
      setAttribute(name, value) {
        triggerAttributes.set(name, value);
      }
    }
  },
  emit(event) {
    popoverEvents.push(event);
  }
});
// Browser stubs for tracking the open popover: window listeners, animation frames, ResizeObserver.
const windowListeners = new Map();
globalThis.window = {
  addEventListener: (type, listener) => windowListeners.set(type, listener),
  removeEventListener: (type, listener) => {
    if (windowListeners.get(type) === listener) windowListeners.delete(type);
  }
};
let frames = new Map();
let nextFrame = 1;
globalThis.requestAnimationFrame = (callback) => {
  frames.set(nextFrame, callback);
  return nextFrame++;
};
globalThis.cancelAnimationFrame = (id) => frames.delete(id);
const runFrames = () => {
  const pending = frames;
  frames = new Map();
  pending.forEach((callback) => callback());
};
const observers = [];
globalThis.ResizeObserver = class {
  constructor(callback) {
    this.callback = callback;
    this.targets = new Set();
    observers.push(this);
  }
  observe(target) {
    this.targets.add(target);
  }
  disconnect() {
    this.targets.clear();
  }
};

popoverPickerLike.openPopover();
assert.equal(popoverPickerLike.isOpen, true);
assert.equal(popoverPickerLike.elements.root.hidden, false);
assert.equal(triggerAttributes.get("aria-expanded"), "true");
const popoverRoot = popoverPickerLike.elements.root;
assert.deepEqual([...windowListeners.keys()].sort(), ["resize", "scroll"]);
assert.equal(observers.at(-1).targets.has(popoverRoot), true);

// Scrolled so the trigger sits near the bottom: re-placed above, once per frame.
Object.assign(popoverTrigger, rect(16, 700, 120, 38));
windowListeners.get("scroll")();
windowListeners.get("scroll")();
assert.equal(frames.size, 1, "updates are batched per frame");
assert.deepEqual([...popoverRoot.classes], []);
runFrames();
assert.deepEqual([...popoverRoot.classes], ["gb-picker--above"]);
// Back near the top, noticed through the picker resizing.
Object.assign(popoverTrigger, rect(16, 16, 120, 38));
observers.at(-1).callback();
runFrames();
assert.deepEqual([...popoverRoot.classes], []);
// The window narrows until a trigger on the right side has no room for a left-aligned picker.
Object.assign(popoverTrigger, rect(500, 16, 120, 38));
viewport(1000, 800);
windowListeners.get("resize")();
runFrames();
assert.deepEqual([...popoverRoot.classes], []);
viewport(700, 800);
windowListeners.get("resize")();
runFrames();
assert.deepEqual([...popoverRoot.classes], ["gb-picker--align-end"]);

windowListeners.get("scroll")(); // pending when the popover closes
popoverPickerLike.closePopover();
assert.equal(popoverPickerLike.isOpen, false);
assert.equal(popoverPickerLike.elements.root.hidden, true);
assert.equal(triggerAttributes.get("aria-expanded"), "false");
assert.deepEqual(popoverEvents, ["open", "close"]);
assert.equal(windowListeners.size, 0, "close stops tracking");
assert.equal(observers.at(-1).targets.size, 0);
assert.equal(frames.size, 0, "close cancels a pending update");

// destroy() while open stops tracking too.
popoverPickerLike.openPopover();
assert.equal(windowListeners.size, 2);
Object.assign(popoverPickerLike, { cleanups: [], emitter: { clear() {} } });
popoverPickerLike.elements.mount = { remove() {} };
popoverPickerLike.destroy();
assert.equal(windowListeners.size, 0, "destroy stops tracking");
assert.equal(observers.at(-1).targets.size, 0);

delete globalThis.window;
delete globalThis.requestAnimationFrame;
delete globalThis.cancelAnimationFrame;
delete globalThis.ResizeObserver;
delete globalThis.document;

const modePickerLike = createPickerLike();
const modeEvents = [];
Object.assign(modePickerLike, {
  options: { format: "hex", alpha: true },
  mode: "color",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #ffffff 100%)"),
  selectedStop: 0,
  isStopSelected: true,
  color: parseColor("#ff4d6d"),
  hsva: { h: 349.2134831460674, s: 69.804, v: 100, a: 1 },
  sync() {},
  emit(event) {
    modeEvents.push(event);
  }
});
modePickerLike.setMode("gradient");
assert.equal(modePickerLike.mode, "gradient");
assert.equal(modePickerLike.getValue(), "linear-gradient(90deg, #ff4d6d 0%, #ffffff 100%)");
modePickerLike.setMode("color");
assert.equal(modePickerLike.mode, "color");
assert.equal(modePickerLike.getValue(), "#ff4d6d");
modePickerLike.setMode("color");
assert.deepEqual(modeEvents, ["change", "change"]);

// HEX/RGB/HSL fields edit the selected stop in gradient mode instead of switching to color mode.
const fieldPickerLike = createPickerLike();
const fieldEvents = [];
let fieldSyncs = 0;
Object.assign(fieldPickerLike, {
  options: { format: "hex", alpha: true },
  mode: "gradient",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #808080 50%, #ffffff 100%)"),
  selectedStop: 1,
  isStopSelected: true,
  color: parseColor("#808080"),
  hsva: { h: 0, s: 0, v: 50.196, a: 1 },
  sync() {
    fieldSyncs += 1;
  },
  emit(event) {
    fieldEvents.push(event);
  }
});
fieldPickerLike.applyColorInput("#00ff00");
assert.equal(fieldPickerLike.mode, "gradient");
assert.equal(fieldPickerLike.getValue(), "linear-gradient(90deg, #000000 0%, #00ff00 50%, #ffffff 100%)");
assert.equal(fieldPickerLike.selectedStop, 1);
assert.deepEqual(fieldEvents, ["change", "commit"]);
fieldPickerLike.applyColorInput("hsl(240, 100%, 50%)");
assert.equal(fieldPickerLike.getValue(), "linear-gradient(90deg, #000000 0%, #0000ff 50%, #ffffff 100%)");
fieldEvents.length = 0;
const syncsBeforeInvalid = fieldSyncs;
fieldPickerLike.applyColorInput("not a color");
assert.equal(fieldPickerLike.getValue(), "linear-gradient(90deg, #000000 0%, #0000ff 50%, #ffffff 100%)");
assert.deepEqual(fieldEvents, [], "invalid input emits nothing");
assert.equal(fieldSyncs, syncsBeforeInvalid + 1, "invalid input re-syncs the fields to the current value");
fieldPickerLike.mode = "color";
fieldPickerLike.applyColorInput("rgb(255, 0, 0)");
assert.equal(fieldPickerLike.getValue(), "#ff0000");

// alpha: false keeps every color opaque, whichever way it comes in.
const opaquePickerLike = createPickerLike();
Object.assign(opaquePickerLike, {
  options: { format: "rgb", alpha: false },
  mode: "color",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #ffffff 100%)"),
  selectedStop: 0,
  isStopSelected: true,
  color: parseColor("#ff0000"),
  hsva: { h: 0, s: 100, v: 100, a: 1 },
  sync() {},
  emit() {}
});
opaquePickerLike.setValue("rgba(0, 0, 255, 0.5)");
assert.equal(opaquePickerLike.getValue(), "rgb(0, 0, 255)");
assert.equal(opaquePickerLike.hsva.a, 1);
opaquePickerLike.updateColor({ a: 0.25 });
assert.equal(opaquePickerLike.getValue(), "rgb(0, 0, 255)");
opaquePickerLike.applyColorInput("hsla(120, 100%, 50%, 0.1)");
assert.equal(opaquePickerLike.getValue(), "rgb(0, 255, 0)");
opaquePickerLike.setValue("linear-gradient(90deg, rgba(255, 0, 0, 0.2) 0%, rgba(0, 0, 255, 0.4) 100%)");
assert.equal(opaquePickerLike.getValue(), "linear-gradient(90deg, #ff0000 0%, #0000ff 100%)");
assert.equal(opaquePickerLike.color.a, 1);
opaquePickerLike.applyColorInput("rgba(0, 255, 0, 0.5)"); // edits the selected stop
assert.equal(opaquePickerLike.getValue(), "linear-gradient(90deg, #00ff00 0%, #0000ff 100%)");
opaquePickerLike.setValue({ type: "linear", angle: 45, stops: [
  { color: { r: 0, g: 0, b: 0, a: 0 }, position: 0 },
  { color: { r: 255, g: 255, b: 255, a: 0.5 }, position: 100 }
] });
assert.equal(opaquePickerLike.getValue(), "linear-gradient(45deg, #000000 0%, #ffffff 100%)");

const gradient = parseGradient("linear-gradient(90deg, #000 0%, rgba(255, 255, 255, 0.5) 100%)");
assert.equal(gradient.type, "linear");
assert.equal(gradient.angle, 90);
assert.equal(gradient.stops.length, 2);
assert.equal(formatGradient(gradient), "linear-gradient(90deg, #000000 0%, rgba(255, 255, 255, 0.5) 100%)");

// Gradient angles wrap like CSS and accept every angle unit.
const angleOf = (value) => parseGradient(`linear-gradient(${value}, #000, #fff)`).angle;
assert.equal(angleOf("-45deg"), 315);
assert.equal(angleOf("450deg"), 90);
assert.equal(angleOf("360deg"), 0);
assert.equal(angleOf("0.25turn"), 90);
assert.equal(angleOf("100grad"), 90);
assert.equal(Math.round(angleOf("3.14159265rad")), 180);
assert.equal(angleOf("to left"), 270);
assert.equal(formatGradient(parseGradient("linear-gradient(-90deg, #000 0%, #fff 100%)")), "linear-gradient(270deg, #000000 0%, #ffffff 100%)");
assert.equal(formatGradient({ type: "linear", angle: -45, stops: gradient.stops }), "linear-gradient(315deg, #000000 0%, rgba(255, 255, 255, 0.5) 100%)");
assert.throws(() => parseGradient("linear-gradient(abcdeg, #000, #fff)"), Error);
assert.throws(() => formatGradient({ type: "linear", angle: Number.NaN, stops: gradient.stops }), Error);

const pickerLike = createPickerLike();
const emittedEvents = [];
Object.assign(pickerLike, {
  mode: "gradient",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #ffffff 100%)"),
  selectedStop: 0,
  isStopSelected: true,
  color: parseColor("#000000"),
  hsva: { h: 0, s: 0, v: 0, a: 1 },
  sync() {},
  emit(event) {
    emittedEvents.push(event);
  }
});
pickerLike.addStop();
assert.equal(pickerLike.gradient.stops.length, 3);
assert.equal(pickerLike.gradient.stops[1].position, 50);
assert.deepEqual(pickerLike.gradient.stops[1].color, { r: 128, g: 128, b: 128, a: 1 });
assert.equal(formatGradient(pickerLike.gradient), "linear-gradient(90deg, #000000 0%, #808080 50%, #ffffff 100%)");
assert.deepEqual(emittedEvents, ["change", "commit"]);

// Moving a stop with the keyboard keeps the same stop selected when it passes or ties a neighbour.
const keyEvent = (key, shiftKey = false) => ({ key, shiftKey, preventDefault() {} });
const keyPickerLike = createPickerLike();
const keyEvents = [];
Object.assign(keyPickerLike, {
  mode: "gradient",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #808080 50%, #ff0000 52%, #ffffff 100%)"),
  selectedStop: 1,
  isStopSelected: true,
  color: parseColor("#808080"),
  hsva: { h: 0, s: 0, v: 50.196, a: 1 },
  sync() {},
  emit(event) {
    keyEvents.push(event);
  }
});
const selectedHex = (picker) => formatColor(picker.gradient.stops[picker.selectedStop].color, "hex");
keyPickerLike.keyStop(keyEvent("ArrowRight"), keyPickerLike.selectedStop);
keyPickerLike.keyStop(keyEvent("ArrowRight"), keyPickerLike.selectedStop); // ties red at 52%
assert.equal(selectedHex(keyPickerLike), "#808080");
keyPickerLike.keyStop(keyEvent("ArrowRight"), keyPickerLike.selectedStop); // passes red
assert.equal(selectedHex(keyPickerLike), "#808080");
keyPickerLike.keyStop(keyEvent("ArrowRight"), keyPickerLike.selectedStop);
assert.equal(formatGradient(keyPickerLike.gradient), "linear-gradient(90deg, #000000 0%, #ff0000 52%, #808080 54%, #ffffff 100%)");
keyPickerLike.keyStop(keyEvent("ArrowLeft", true), keyPickerLike.selectedStop); // back past red
assert.equal(selectedHex(keyPickerLike), "#808080");
assert.equal(formatGradient(keyPickerLike.gradient), "linear-gradient(90deg, #000000 0%, #808080 44%, #ff0000 52%, #ffffff 100%)");
keyPickerLike.keyStop(keyEvent("ArrowRight", true), keyPickerLike.selectedStop);
keyPickerLike.keyStop(keyEvent("ArrowLeft", true), keyPickerLike.selectedStop); // 54 -> 44 -> 54 -> 44
for (let press = 0; press < 8; press += 1) keyPickerLike.keyStop(keyEvent("ArrowRight"), keyPickerLike.selectedStop);
assert.equal(selectedHex(keyPickerLike), "#808080"); // tied with red at 52%, arrived from the left
keyPickerLike.keyStop(keyEvent("ArrowLeft"), keyPickerLike.selectedStop);
assert.equal(formatGradient(keyPickerLike.gradient), "linear-gradient(90deg, #000000 0%, #808080 51%, #ff0000 52%, #ffffff 100%)");
assert.equal(keyEvents.filter((event) => event === "commit").length, 16);
for (let press = 0; press < 20; press += 1) keyPickerLike.keyStop(keyEvent("ArrowRight", true), keyPickerLike.selectedStop);
assert.equal(selectedHex(keyPickerLike), "#808080", "clamped at 100% and still selected");
assert.equal(formatGradient(keyPickerLike.gradient), "linear-gradient(90deg, #000000 0%, #ff0000 52%, #ffffff 100%, #808080 100%)");
// 51 -> 61 -> 71 -> 81 -> 91 -> 100 moves five times; the other 15 presses are no-ops.
assert.equal(keyEvents.filter((event) => event === "commit").length, 21);
assert.equal(keyEvents.filter((event) => event === "change").length, 21);
let prevented = false;
keyPickerLike.keyStop({ ...keyEvent("ArrowRight"), preventDefault() { prevented = true; } }, keyPickerLike.selectedStop);
assert.equal(prevented, true, "arrow keys at the edge still don't scroll the page");
assert.equal(keyEvents.length, 42);

// Arrow keys on the saturation/brightness area at an edge change nothing and emit nothing.
const svKeyEvents = [];
const svKeyPickerLike = createPickerLike();
Object.assign(svKeyPickerLike, {
  mode: "color",
  color: parseColor("#ff0000"),
  hsva: { h: 0, s: 100, v: 100, a: 1 },
  sync() {},
  emit(event) {
    svKeyEvents.push(event);
  }
});
svKeyPickerLike.keySv(keyEvent("ArrowRight"));
svKeyPickerLike.keySv(keyEvent("ArrowUp", true));
assert.deepEqual(svKeyEvents, []);
svKeyPickerLike.keySv(keyEvent("ArrowLeft"));
assert.deepEqual(svKeyEvents, ["change", "commit"]);
assert.equal(svKeyPickerLike.hsva.s, 99);

// Adding a stop where one already sits selects the new stop, not the existing one.
const tiePickerLike = createPickerLike();
Object.assign(tiePickerLike, {
  mode: "gradient",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #ff0000 50%, #ffffff 100%)"),
  selectedStop: 0,
  isStopSelected: true,
  color: parseColor("#000000"),
  hsva: { h: 0, s: 0, v: 0, a: 1 },
  sync() {},
  emit() {}
});
tiePickerLike.addStop();
assert.equal(tiePickerLike.gradient.stops.length, 4);
assert.equal(tiePickerLike.selectedStop, 2);
tiePickerLike.applyColorInput("#00ff00");
assert.equal(formatGradient(tiePickerLike.gradient), "linear-gradient(90deg, #000000 0%, #ff0000 50%, #00ff00 50%, #ffffff 100%)");

const removePickerLike = createPickerLike();
const removeEvents = [];
Object.assign(removePickerLike, {
  mode: "gradient",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #808080 50%, #ffffff 100%)"),
  selectedStop: 1,
  isStopSelected: true,
  color: parseColor("#808080"),
  hsva: { h: 0, s: 0, v: 50.196, a: 1 },
  sync() {},
  emit(event) {
    removeEvents.push(event);
  }
});
removePickerLike.removeStop();
assert.equal(removePickerLike.gradient.stops.length, 2);
assert.equal(formatGradient(removePickerLike.gradient), "linear-gradient(90deg, #000000 0%, #ffffff 100%)");
assert.equal(removePickerLike.selectedStop, 1);
assert.deepEqual(removePickerLike.color, parseColor("#ffffff"));
assert.deepEqual(removeEvents, ["change", "commit"]);

const minimumStopsPickerLike = createPickerLike();
const minimumStopsEvents = [];
Object.assign(minimumStopsPickerLike, {
  mode: "gradient",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #ffffff 100%)"),
  selectedStop: 1,
  isStopSelected: true,
  color: parseColor("#ffffff"),
  hsva: { h: 0, s: 0, v: 100, a: 1 },
  sync() {},
  emit(event) {
    minimumStopsEvents.push(event);
  }
});
minimumStopsPickerLike.removeStop();
assert.equal(minimumStopsPickerLike.gradient.stops.length, 2);
assert.equal(formatGradient(minimumStopsPickerLike.gradient), "linear-gradient(90deg, #000000 0%, #ffffff 100%)");
assert.deepEqual(minimumStopsEvents, []);

const originalWindow = globalThis.window;
const pointerListeners = new Map();
globalThis.window = {
  addEventListener(type, listener) {
    pointerListeners.set(type, listener);
  },
  removeEventListener(type) {
    pointerListeners.delete(type);
  }
};
const dragMinimumStopsPickerLike = createPickerLike();
const dragMinimumStopsEvents = [];
const classNames = new Set();
Object.assign(dragMinimumStopsPickerLike, {
  options: { classPrefix: "gb", alpha: true },
  mode: "gradient",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #ffffff 100%)"),
  selectedStop: 1,
  isStopSelected: true,
  stopDeletePreview: false,
  color: parseColor("#ffffff"),
  hsva: { h: 0, s: 0, v: 100, a: 1 },
  elements: {
    root: {
      classList: {
        add(name) {
          classNames.add(name);
        },
        remove(name) {
          classNames.delete(name);
        },
        toggle(name, force) {
          if (force) classNames.add(name);
          else classNames.delete(name);
        }
      }
    },
    stops: {
      getBoundingClientRect() {
        return { left: 0, width: 100 };
      }
    },
    gradientRail: {
      getBoundingClientRect() {
        return { left: 0, right: 100, top: 0, bottom: 20 };
      }
    }
  },
  sync() {},
  emit(event) {
    dragMinimumStopsEvents.push(event);
  }
});
dragMinimumStopsPickerLike.dragStop({
  button: 0,
  clientX: 100,
  clientY: 10,
  preventDefault() {},
  stopPropagation() {}
}, 1);
pointerListeners.get("pointermove")({ clientX: 120, clientY: 40 });
pointerListeners.get("pointerup")({ clientX: 120, clientY: 40 });
assert.equal(dragMinimumStopsPickerLike.gradient.stops.length, 2);
assert.equal(formatGradient(dragMinimumStopsPickerLike.gradient), "linear-gradient(90deg, #000000 0%, #ffffff 100%)");
assert.equal(dragMinimumStopsPickerLike.stopDeletePreview, false);
assert.equal(classNames.has("gb-picker--delete-stop"), false);
assert.deepEqual(dragMinimumStopsEvents, [], "the stop never left 100%, so nothing changed");
assert.equal(pointerListeners.size, 0, "drag listeners are removed on pointerup");

// pointercancel ends a stop drag without removing the stop, even when it was dragged off the rail.
const cancelEvents = [];
const cancelPickerLike = createPickerLike();
Object.assign(cancelPickerLike, dragMinimumStopsPickerLike, {
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #ff0000 50%, #ffffff 100%)"),
  emit(event) {
    cancelEvents.push(event);
  }
});
const pointer = (pointerId, clientX, clientY, button = 0) => ({ pointerId, clientX, clientY, button, preventDefault() {}, stopPropagation() {} });
cancelPickerLike.dragStop(pointer(1, 50, 10, 2), 1); // right-click doesn't start a drag
assert.equal(pointerListeners.size, 0);
assert.equal(cancelPickerLike.selectedStop, 1);
cancelPickerLike.selectedStop = 0;
cancelPickerLike.dragStop(pointer(1, 50, 10, 1), 1); // neither does middle-click
assert.equal(pointerListeners.size, 0);
assert.equal(cancelPickerLike.selectedStop, 0, "non-primary button doesn't select the stop");
assert.deepEqual(cancelEvents, []);
cancelPickerLike.dragStop(pointer(1, 50, 10), 1);
pointerListeners.get("pointermove")(pointer(2, 0, 10)); // a second finger is ignored
assert.equal(cancelPickerLike.gradient.stops[1].position, 50);
pointerListeners.get("pointerup")(pointer(2, 0, 10)); // and so is its release
assert.equal(pointerListeners.size, 3, "drag keeps going after another pointer is released");
pointerListeners.get("pointermove")(pointer(1, 60, 40));
assert.equal(cancelPickerLike.stopDeletePreview, true);
pointerListeners.get("pointercancel")(pointer(1, 60, 40));
assert.equal(cancelPickerLike.gradient.stops.length, 3, "cancelled drag keeps the stop");
assert.equal(cancelPickerLike.gradient.stops[1].position, 60);
assert.equal(cancelPickerLike.stopDeletePreview, false);
assert.equal(classNames.has("gb-picker--delete-stop"), false);
assert.deepEqual(cancelEvents, ["change", "commit"]);
assert.equal(pointerListeners.size, 0, "drag listeners are removed on pointercancel");

// pointercancel commits a saturation/brightness drag.
const svEvents = [];
const svPickerLike = createPickerLike();
Object.assign(svPickerLike, {
  mode: "color",
  color: parseColor("#ff0000"),
  hsva: { h: 0, s: 100, v: 100, a: 1 },
  elements: { sv: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) } },
  sync() {},
  emit(event) {
    svEvents.push(event);
  }
});
svPickerLike.dragSv(pointer(1, 0, 100, 2)); // right-click: no color change, no drag
assert.deepEqual(svEvents, []);
assert.equal(pointerListeners.size, 0);
svPickerLike.dragSv(pointer(1, 50, 50));
pointerListeners.get("pointercancel")(pointer(1, 50, 50));
assert.deepEqual(svEvents, ["change", "commit"]);
assert.equal(pointerListeners.size, 0);

// destroy() during a drag removes the window listeners and fires nothing more.
const destroyEvents = [];
const destroyPickerLike = createPickerLike();
Object.assign(destroyPickerLike, svPickerLike, {
  cleanups: [],
  isOpen: false,
  emitter: { clear() {} },
  emit(event) {
    destroyEvents.push(event);
  }
});
destroyPickerLike.elements = { ...svPickerLike.elements, mount: { remove() {} } };
destroyPickerLike.dragSv(pointer(1, 10, 10));
destroyPickerLike.destroy();
assert.equal(pointerListeners.size, 0, "destroy removes drag listeners");
assert.deepEqual(destroyEvents, ["change"]);
globalThis.window = originalWindow;

// Package entry points, loaded the way consumers load them.
assert.equal(typeof GradientBro, "function");

const require = createRequire(import.meta.url);
const cjs = require("gradient-bro"); // self-reference resolves through package.json "exports"
assert.equal(typeof cjs.GradientBro, "function", "require() exposes the class");
assert.equal(cjs.formatColor(cjs.parseColor("#abc")), "#aabbcc");
assert.equal(typeof require("../dist/cjs/index.js").parseGradient, "function");
assert.deepEqual(JSON.parse(readFileSync("dist/cjs/package.json", "utf8")), { type: "commonjs" });

const esm = await import("gradient-bro");
assert.equal(esm.GradientBro, GradientBro, "import resolves to the ESM build");

for (const file of ["dist/gradient-bro.iife.js", "dist/gradient-bro.min.js"]) {
  const sandbox = {};
  sandbox.globalThis = sandbox;
  vm.runInNewContext(readFileSync(file, "utf8"), sandbox);
  const Global = sandbox.GradientBro;
  assert.equal(typeof Global, "function", `${file} sets window.GradientBro to the class`);
  assert.equal(Global.GradientBro, Global, `${file} keeps GradientBro.GradientBro working`);
  assert.equal(Global.formatGradient(Global.parseGradient("linear-gradient(0.5turn, #000, #fff)")), "linear-gradient(180deg, #000000 0%, #ffffff 100%)");
}

for (const file of ["dist/index.d.ts", "dist/cjs/index.d.ts", "dist/gradient-bro.css", "dist/gradient-bro.min.js.map"]) {
  assert.equal(existsSync(file), true, `${file} is built`);
}

console.log("All tests passed.");
