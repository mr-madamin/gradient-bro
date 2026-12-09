// Entry point for the <script> tag builds (dist/gradient-bro.iife.js and .min.js).
// Exposes the class itself as `window.GradientBro`, with the helpers attached to it:
//   new GradientBro("#picker");  GradientBro.parseColor("#fff");
// `GradientBro.GradientBro` also works, matching the module exports.
import * as api from "./index.js";

const GradientBro = Object.assign(api.GradientBro, api);

(globalThis as typeof globalThis & { GradientBro: typeof GradientBro }).GradientBro = GradientBro;
