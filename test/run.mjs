import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { GradientBro, formatColor, formatGradient, parseColor, parseGradient } from "../dist/index.js";

assert.equal(formatColor(parseColor("#abc"), "hex"), "#aabbcc");
assert.equal(formatColor(parseColor("rgba(255, 0, 128, 0.5)"), "rgb"), "rgba(255, 0, 128, 0.5)");
assert.equal(formatColor(parseColor("hsl(210, 100%, 50%)"), "hex"), "#0080ff");

const hueMaxPickerLike = Object.create(GradientBro.prototype);
const hueMaxEvents = [];
Object.assign(hueMaxPickerLike, {
  mode: "color",
  color: parseColor("#ff0000"),
  sync() {},
  emit(event) {
    hueMaxEvents.push(event);
  }
});
hueMaxPickerLike.updateColor({ h: 359 });
assert.equal(formatColor(hueMaxPickerLike.color, "hsl"), "hsl(359, 100%, 50%)");
assert.notEqual(formatColor(hueMaxPickerLike.color, "hex"), "#ff0000");
assert.deepEqual(hueMaxEvents, ["change"]);

const popoverPickerLike = Object.create(GradientBro.prototype);
const popoverEvents = [];
const triggerAttributes = new Map([["aria-expanded", "false"]]);
Object.assign(popoverPickerLike, {
  options: { inline: false },
  isOpen: false,
  elements: {
    root: { hidden: true },
    trigger: {
      setAttribute(name, value) {
        triggerAttributes.set(name, value);
      }
    }
  },
  emit(event) {
    popoverEvents.push(event);
  }
});
popoverPickerLike.openPopover();
assert.equal(popoverPickerLike.isOpen, true);
assert.equal(popoverPickerLike.elements.root.hidden, false);
assert.equal(triggerAttributes.get("aria-expanded"), "true");
popoverPickerLike.closePopover();
assert.equal(popoverPickerLike.isOpen, false);
assert.equal(popoverPickerLike.elements.root.hidden, true);
assert.equal(triggerAttributes.get("aria-expanded"), "false");
assert.deepEqual(popoverEvents, ["open", "close"]);

const modePickerLike = Object.create(GradientBro.prototype);
const modeEvents = [];
Object.assign(modePickerLike, {
  options: { format: "hex" },
  mode: "color",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #ffffff 100%)"),
  selectedStop: 0,
  isStopSelected: true,
  color: parseColor("#ff4d6d"),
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

const gradient = parseGradient("linear-gradient(90deg, #000 0%, rgba(255, 255, 255, 0.5) 100%)");
assert.equal(gradient.type, "linear");
assert.equal(gradient.angle, 90);
assert.equal(gradient.stops.length, 2);
assert.equal(formatGradient(gradient), "linear-gradient(90deg, #000000 0%, rgba(255, 255, 255, 0.5) 100%)");

const pickerLike = Object.create(GradientBro.prototype);
const emittedEvents = [];
Object.assign(pickerLike, {
  mode: "gradient",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #ffffff 100%)"),
  selectedStop: 0,
  isStopSelected: true,
  color: parseColor("#000000"),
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

const removePickerLike = Object.create(GradientBro.prototype);
const removeEvents = [];
Object.assign(removePickerLike, {
  mode: "gradient",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #808080 50%, #ffffff 100%)"),
  selectedStop: 1,
  isStopSelected: true,
  color: parseColor("#808080"),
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

const minimumStopsPickerLike = Object.create(GradientBro.prototype);
const minimumStopsEvents = [];
Object.assign(minimumStopsPickerLike, {
  mode: "gradient",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #ffffff 100%)"),
  selectedStop: 1,
  isStopSelected: true,
  color: parseColor("#ffffff"),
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
const dragMinimumStopsPickerLike = Object.create(GradientBro.prototype);
const dragMinimumStopsEvents = [];
const classNames = new Set();
Object.assign(dragMinimumStopsPickerLike, {
  options: { classPrefix: "gb" },
  mode: "gradient",
  gradient: parseGradient("linear-gradient(90deg, #000000 0%, #ffffff 100%)"),
  selectedStop: 1,
  isStopSelected: true,
  stopDeletePreview: false,
  color: parseColor("#ffffff"),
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
assert.deepEqual(dragMinimumStopsEvents, ["change", "commit"]);
globalThis.window = originalWindow;

assert.equal(typeof GradientBro, "function");
assert.equal(existsSync("dist/index.js"), true);
assert.equal(existsSync("dist/gradient-bro.umd.js"), true);
assert.equal(existsSync("dist/index.d.ts"), true);
assert.equal(existsSync("dist/gradient-bro.css"), true);

console.log("All tests passed.");
