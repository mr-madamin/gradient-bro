import type { GradientBro } from "./index.js";

export type ColorFormat = "hex" | "rgb" | "hsl" | "css";
export type OutputField = "hex" | "rgb" | "hsl" | "css";
export type PickerMode = "color" | "gradient";
export type GradientBroEvent = "change" | "commit" | "open" | "close";

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface HslaColor {
  h: number;
  s: number;
  l: number;
  a: number;
}

export interface HsvaColor {
  h: number;
  s: number;
  v: number;
  a: number;
}

export interface GradientStop {
  color: RgbaColor;
  position: number;
}

export interface LinearGradient {
  type: "linear";
  angle: number;
  stops: GradientStop[];
}

export interface GradientBroOptions {
  value?: string | RgbaColor | LinearGradient;
  mode?: PickerMode;
  format?: ColorFormat;
  fields?: OutputField[];
  alpha?: boolean;
  eyedropper?: boolean;
  swatches?: string[];
  /**
   * Prefix for the generated class names (default `"gb"`, giving `.gb-picker`, `.gb-sv`, ...).
   * The bundled stylesheet only targets `.gb-*`: with another prefix the picker is unstyled
   * until you provide your own CSS, e.g. a copy of gradient-bro.css with `.gb-` renamed.
   * Theme variables keep their `--gb-*` names either way.
   */
  classPrefix?: string;
  inline?: boolean;
  onChange?: (value: string, instance: GradientBro) => void;
  onCommit?: (value: string, instance: GradientBro) => void;
}

export type GradientBroHandler = (value: string, instance: GradientBro) => void;
