# Gradient Bro

A zero-runtime-dependency vanilla JavaScript color picker with linear gradient support.

## Features

- Pick solid colors or edit CSS linear gradients.
- Edit HEX, RGB, HSL, and CSS values directly.
- Copy any output format with per-field copy buttons.
- Use alpha, hue, saturation, and brightness controls.
- Choose from built-in tone-ordered swatches or pass your own.
- Add, drag, reorder, and remove gradient stops.
- Use the browser EyeDropper API when supported.

## Install

```sh
npm install gradient-bro
```

The package ships ESM (`import`), CommonJS (`require`), TypeScript types for both, and the stylesheet at `gradient-bro/style.css`:

```js
import { GradientBro } from "gradient-bro";
import "gradient-bro/style.css"; // with a bundler that handles CSS imports

const { GradientBro } = require("gradient-bro");
```

Without a build step, use the `<script>` build. It defines a global `GradientBro` class with the helpers attached (`GradientBro.parseColor`, `GradientBro.formatGradient`, ...):

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/gradient-bro@0.1.0/dist/gradient-bro.css">
<script src="https://cdn.jsdelivr.net/npm/gradient-bro@0.1.0/dist/gradient-bro.min.js"></script>
<script>
  const picker = new GradientBro("#picker");
</script>
```

## Usage

```html
<link rel="stylesheet" href="node_modules/gradient-bro/dist/gradient-bro.css">
<div id="picker"></div>
<script type="module">
  import { GradientBro } from "gradient-bro";

  const picker = new GradientBro("#picker", {
    mode: "gradient",
    value: "linear-gradient(90deg, #ff4d6d 0%, #4d96ff 100%)",
    onChange(value) {
      document.body.style.background = value;
    }
  });
</script>
```

## Framework Snippets

### Plain JavaScript

```js
import { GradientBro } from "gradient-bro";
import "gradient-bro/style.css";

const picker = new GradientBro("#picker", {
  mode: "gradient",
  value: "linear-gradient(90deg, #ff4d6d 0%, #4d96ff 100%)",
  onChange(value) {
    document.querySelector(".preview").style.background = value;
  }
});
```

### React

```jsx
import { useEffect, useRef } from "react";
import { GradientBro } from "gradient-bro";
import "gradient-bro/style.css";

export function ColorPicker() {
  const containerRef = useRef(null);
  const pickerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current) return;

    pickerRef.current = new GradientBro(containerRef.current, {
      mode: "gradient",
      value: "linear-gradient(90deg, #ff4d6d 0%, #4d96ff 100%)",
      onChange(value) {
        document.body.style.background = value;
      }
    });

    return () => pickerRef.current?.destroy();
  }, []);

  return <div ref={containerRef} />;
}
```

### Vue

```vue
<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { GradientBro } from "gradient-bro";
import "gradient-bro/style.css";

const container = ref(null);
let picker;

onMounted(() => {
  picker = new GradientBro(container.value, {
    mode: "gradient",
    value: "linear-gradient(90deg, #ff4d6d 0%, #4d96ff 100%)",
    onChange(value) {
      document.body.style.background = value;
    }
  });
});

onBeforeUnmount(() => {
  picker?.destroy();
});
</script>

<template>
  <div ref="container" />
</template>
```

## Gradient Editing

In gradient mode, click an empty spot on the gradient rail to add a stop at that position. New stops are created with the interpolated color from the gradient at the click point.

Drag a stop horizontally to move it. Drag a stop outside the rail and release to remove it. Click outside a stop to clear the active stop selection.

The `Add stop` button inserts an interpolated stop at 50%. `Remove stop` removes the selected stop, while preserving the minimum two stops needed for a valid gradient.

## API

```ts
new GradientBro(container, {
  value,
  mode: "color" | "gradient",
  format: "hex" | "rgb" | "hsl" | "css",
  fields: ["hex", "rgb", "hsl", "css"],
  alpha: true,
  eyedropper: true,
  swatches: ["#ff4d6d", "#4d96ff"],
  classPrefix: "gb", // see "Custom class prefix" below
  inline: true,
  onChange(value, instance) {},
  onCommit(value, instance) {}
});
```

```ts
picker.setMode("color");
picker.setMode("gradient");
```

Exports include `GradientBro`, `parseColor`, `parseGradient`, `formatColor`, and `formatGradient`.

## Controls

- `HEX`, `RGB`, `HSL`, and `CSS` fields each include a copy icon and can be shown or hidden with `fields`.
- The `CSS` field contains the full current value, including `linear-gradient(...)` in gradient mode.
- Set `alpha: false` to hide the alpha slider and keep every color opaque. Translucent values passed in (`value`, `setValue`, typed into a field) have their alpha dropped.
- The `Eyedropper` button appears only when enabled and the current browser supports `window.EyeDropper`.
- Set `inline: false` to render a compact trigger that opens the picker as a popover. The popover closes on outside click, Escape, or trigger toggle. It opens below the trigger, and flips to the trigger's right edge or above it when it would otherwise run off the screen, re-checking while open as the page scrolls, the window resizes, or the picker changes size.

## Examples

Run `npm run preview` in the repository and open `/examples/` to browse focused examples for basic colors, gradient editing, form integration, theming, programmatic control, and compact trigger UIs.

## Styling

Gradient Bro ships plain CSS and does not use Shadow DOM. Override stable classes such as `.gb-picker`, `.gb-sv`, `.gb-hue`, `.gb-alpha`, and `.gb-gradient-stop`, or theme with CSS variables:

```css
.gb-picker {
  --gb-bg: #101828;
  --gb-text: #f8fafc;
  --gb-border: #344054;
  --gb-accent: #38bdf8;
  --gb-radius: 6px;
}
```

Variables can be set on `.gb-picker`, on `.gb-popover` (themes the trigger too), or on any ancestor such as `:root`.

| Variable | Default | Used for |
| --- | --- | --- |
| `--gb-bg` | `#ffffff` | Picker and trigger background |
| `--gb-text` | `#172033` | Text |
| `--gb-muted` | `#697386` | Labels and copy icons |
| `--gb-border` | `#d9dee8` | Borders |
| `--gb-accent` | `#2563eb` | Focus rings, hover, selected stop |
| `--gb-danger` | `#ef4444` | Stop about to be removed by dragging off the rail |
| `--gb-input-bg` | same as `--gb-bg` | Text and number inputs |
| `--gb-button-bg` | `--gb-bg` mixed with 4% `--gb-text` | Buttons |
| `--gb-checker` | `#d7dce5` | Transparency checkerboard in the preview and alpha slider |
| `--gb-radius` | `8px` | Corner radius |
| `--gb-control-size` | `14px` | Saturation/brightness handle size |
| `--gb-shadow` | `0 18px 45px rgba(17, 24, 39, 0.16)` | Picker shadow |

### Custom class prefix

`classPrefix` changes the generated class names (`classPrefix: "my"` renders `.my-picker`, `.my-sv`, ...), but the bundled stylesheet only targets `.gb-*`. With another prefix the picker is unstyled until you ship a stylesheet for it, for example a copy with the selectors renamed:

```sh
sed 's/\.gb-/.my-/g' node_modules/gradient-bro/dist/gradient-bro.css > src/my-picker.css
```

Load that file instead of `gradient-bro/style.css`. The theme variables keep their `--gb-*` names.

## Build

```sh
npm install
npm test
```
