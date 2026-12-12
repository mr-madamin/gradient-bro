import {
  clamp,
  formatColor,
  hsvaToRgba,
  parseColor,
  rgbaToHsva
} from "./color.js";
import { defaultGradient, formatGradient, gradientBackground, normalizeGradient, parseGradient } from "./gradient.js";
import { Emitter } from "./events.js";
import type {
  GradientBroEvent,
  GradientBroHandler,
  GradientBroOptions,
  GradientStop,
  HsvaColor,
  LinearGradient,
  OutputField,
  PickerMode,
  RgbaColor
} from "./types.js";

export { formatColor, parseColor } from "./color.js";
export { formatGradient, parseGradient } from "./gradient.js";
export type {
  ColorFormat,
  GradientBroEvent,
  GradientBroHandler,
  GradientBroOptions,
  GradientStop,
  HslaColor,
  HsvaColor,
  LinearGradient,
  OutputField,
  PickerMode,
  RgbaColor
} from "./types.js";

type FieldElements = Record<OutputField, HTMLInputElement | undefined>;

type Elements = {
  mount: HTMLElement;
  root: HTMLDivElement;
  trigger?: HTMLButtonElement;
  triggerSwatch?: HTMLSpanElement;
  triggerValue?: HTMLSpanElement;
  sv: HTMLDivElement;
  svHandle: HTMLDivElement;
  hue: HTMLInputElement;
  alpha?: HTMLInputElement;
  preview: HTMLDivElement;
  fields: FieldElements;
  copyButtons: NodeListOf<HTMLButtonElement>;
  swatches: HTMLDivElement;
  gradientPanel: HTMLDivElement;
  gradientRail: HTMLDivElement;
  stops: HTMLDivElement;
  stopStatus: HTMLDivElement;
  angle: HTMLInputElement;
  addStop: HTMLButtonElement;
  removeStop: HTMLButtonElement;
  eyedropper?: HTMLButtonElement;
};

const DEFAULT_SWATCHES = [
  "#ef4444",
  "#f97316",
  "#ffb703",
  "#84cc16",
  "#22c55e",
  "#2ec4b6",
  "#06b6d4",
  "#4d96ff",
  "#6366f1",
  "#7b2cbf",
  "#ff4d6d",
  "#111827",
  "#f8fafc"
];
const HUE_SLIDER_MAX = 359;
const FIELD_ORDER: OutputField[] = ["hex", "rgb", "hsl", "css"];
const DEFAULT_FIELDS: OutputField[] = [...FIELD_ORDER];

const FIELD_LABELS: Record<OutputField, string> = {
  hex: "HEX",
  rgb: "RGB",
  hsl: "HSL",
  css: "CSS"
};

const FIELD_ARIA_LABELS: Record<OutputField, string> = {
  hex: "Hex color",
  rgb: "RGB color",
  hsl: "HSL color",
  css: "CSS color or gradient"
};

export class GradientBro {
  private container: HTMLElement;
  private options: Required<Omit<GradientBroOptions, "value" | "onChange" | "onCommit">> & Pick<GradientBroOptions, "onChange" | "onCommit">;
  private emitter = new Emitter();
  private color: RgbaColor;
  /** Source of truth for the SV area and hue slider; keeps hue/saturation when the color is grey or black. */
  private hsva: HsvaColor;
  private gradient: LinearGradient;
  private selectedStop = 0;
  private isStopSelected = true;
  private mode: PickerMode;
  private elements: Elements;
  private cleanups: Array<() => void> = [];
  private endDrag?: () => void;
  private stopTrackingPopover?: () => void;
  private stopDeletePreview = false;
  private isOpen: boolean;

  constructor(container: HTMLElement | string, options: GradientBroOptions = {}) {
    const target = typeof container === "string" ? document.querySelector<HTMLElement>(container) : container;
    if (!target) throw new Error("GradientBro container was not found.");
    this.container = target;
    this.options = {
      mode: options.mode ?? "color",
      format: options.format ?? "hex",
      fields: this.normalizeFields(options.fields),
      alpha: options.alpha ?? true,
      eyedropper: options.eyedropper ?? true,
      swatches: options.swatches ?? DEFAULT_SWATCHES,
      classPrefix: options.classPrefix ?? "gb",
      inline: options.inline ?? true,
      onChange: options.onChange,
      onCommit: options.onCommit
    };
    this.mode = this.options.mode;
    this.isOpen = this.options.inline;
    this.color = parseColor("#ff4d6d");
    this.hsva = rgbaToHsva(this.color);
    this.gradient = defaultGradient();
    this.applyInitialValue(options.value);
    this.elements = this.render();
    this.bind();
    this.sync();
    if (this.isOpen) this.emit("open");
  }

  getValue(): string {
    return this.mode === "gradient" ? formatGradient(this.gradient) : formatColor(this.color, this.options.format);
  }

  setValue(value: string | RgbaColor | LinearGradient): void {
    if (typeof value === "string" && value.trim().toLowerCase().startsWith("linear-gradient")) {
      this.mode = "gradient";
      this.gradient = this.acceptGradient(parseGradient(value));
      this.selectedStop = 0;
      this.isStopSelected = true;
      this.setColor(this.gradient.stops[0].color);
    } else if (typeof value === "object" && "stops" in value) {
      this.mode = "gradient";
      this.gradient = this.acceptGradient(normalizeGradient(value));
      this.selectedStop = 0;
      this.isStopSelected = true;
      this.setColor(this.gradient.stops[0].color);
    } else {
      this.mode = "color";
      this.setColor(parseColor(value as string | RgbaColor));
    }
    this.sync();
    this.emit("change");
  }

  setMode(mode: PickerMode): void {
    if (!["color", "gradient"].includes(mode)) throw new Error(`Unsupported picker mode: ${mode}`);
    if (mode === this.mode) return;
    const previousMode = this.mode;
    this.mode = mode;
    if (mode === "gradient") {
      this.selectedStop = clamp(this.selectedStop, 0, this.gradient.stops.length - 1);
      this.isStopSelected = true;
      if (previousMode === "color") {
        const stops = [...this.gradient.stops];
        stops[this.selectedStop] = { ...stops[this.selectedStop], color: this.color };
        this.gradient = normalizeGradient({ ...this.gradient, stops });
      }
      this.setColor(this.gradient.stops[this.selectedStop].color);
    }
    this.sync();
    this.emit("change");
  }

  destroy(): void {
    const shouldEmitClose = this.isOpen;
    this.endDrag?.();
    this.stopTrackingPopover?.();
    this.cleanups.forEach((cleanup) => cleanup());
    this.cleanups = [];
    this.elements.mount.remove();
    if (shouldEmitClose) this.emit("close");
    this.emitter.clear();
  }

  on(event: GradientBroEvent, handler: GradientBroHandler): void {
    this.emitter.on(event, handler);
  }

  off(event: GradientBroEvent, handler: GradientBroHandler): void {
    this.emitter.off(event, handler);
  }

  private applyInitialValue(value: GradientBroOptions["value"]): void {
    if (!value) return;
    if (typeof value === "string" && value.trim().toLowerCase().startsWith("linear-gradient")) {
      this.mode = "gradient";
      this.gradient = this.acceptGradient(parseGradient(value));
      this.setColor(this.gradient.stops[0].color);
      return;
    }
    if (typeof value === "object" && "stops" in value) {
      this.mode = "gradient";
      this.gradient = this.acceptGradient(normalizeGradient(value));
      this.setColor(this.gradient.stops[0].color);
      return;
    }
    this.setColor(parseColor(value as string | RgbaColor));
  }

  private normalizeFields(fields: GradientBroOptions["fields"]): OutputField[] {
    if (!fields) return [...DEFAULT_FIELDS];
    const uniqueFields = new Set<OutputField>();
    fields.forEach((field) => {
      if (FIELD_ORDER.includes(field)) uniqueFields.add(field);
    });
    return [...uniqueFields];
  }

  private renderField(field: OutputField): string {
    const p = this.options.classPrefix;
    const label = FIELD_LABELS[field];
    const className = field === "css" ? ` class="${p}-css-field"` : "";
    return `<label${className}><span>${label}</span><button class="${p}-copy" type="button" data-copy="${field}" aria-label="Copy ${label} code">${copyIcon()}</button><input class="${p}-${field}" aria-label="${FIELD_ARIA_LABELS[field]}"></label>`;
  }

  private render(): Elements {
    const p = this.options.classPrefix;
    const mount = this.options.inline ? undefined : el("div", `${p}-popover`);
    const trigger = this.options.inline ? undefined : document.createElement("button");
    const root = el("div", `${p}-picker ${p}-picker--${this.options.inline ? "inline" : "popover"}`);
    const fields = this.options.fields.map((field) => this.renderField(field)).join("");
    if (trigger) {
      trigger.type = "button";
      trigger.className = `${p}-trigger`;
      trigger.setAttribute("aria-haspopup", "dialog");
      trigger.setAttribute("aria-expanded", "false");
      trigger.setAttribute("aria-label", "Open color picker");
      trigger.innerHTML = `<span class="${p}-trigger-swatch" aria-hidden="true"></span><span class="${p}-trigger-value"></span>`;
    }
    root.hidden = !this.options.inline;
    root.innerHTML = `
      <div class="${p}-top">
        <div class="${p}-sv" role="slider" aria-label="Saturation and brightness" tabindex="0">
          <div class="${p}-sv-handle"></div>
        </div>
        <div class="${p}-preview" aria-label="Selected color preview"></div>
      </div>
      <label class="${p}-control"><span>Hue</span><input class="${p}-hue" type="range" min="0" max="${HUE_SLIDER_MAX}" value="0" aria-label="Hue"></label>
      ${this.options.alpha ? `<label class="${p}-control"><span>Alpha</span><input class="${p}-alpha" type="range" min="0" max="100" value="100" aria-label="Alpha"></label>` : ""}
      <div class="${p}-inputs">${fields}</div>
      <div class="${p}-actions"></div>
      <div class="${p}-swatches" aria-label="Color swatches"></div>
      <div class="${p}-gradient-panel">
        <div class="${p}-gradient-rail" aria-label="Gradient rail"><div class="${p}-gradient-stops"></div></div>
        <div class="${p}-stop-status" aria-live="polite" aria-atomic="true"></div>
        <div class="${p}-gradient-tools">
          <label><span>Angle</span><input class="${p}-angle" type="number" value="90" aria-label="Gradient angle"></label>
          <button class="${p}-add-stop" type="button">Add stop</button>
          <button class="${p}-remove-stop" type="button">Remove stop</button>
        </div>
      </div>
    `;
    const mountNode = mount ?? root;
    if (mount) {
      mount.append(trigger!, root);
      this.container.append(mount);
    } else {
      this.container.append(root);
    }

    const actions = root.querySelector<HTMLDivElement>(`.${p}-actions`)!;
    const eyedropper = this.createEyedropperButton(actions);
    return {
      mount: mountNode,
      root,
      trigger,
      triggerSwatch: trigger?.querySelector<HTMLSpanElement>(`.${p}-trigger-swatch`) ?? undefined,
      triggerValue: trigger?.querySelector<HTMLSpanElement>(`.${p}-trigger-value`) ?? undefined,
      sv: root.querySelector<HTMLDivElement>(`.${p}-sv`)!,
      svHandle: root.querySelector<HTMLDivElement>(`.${p}-sv-handle`)!,
      hue: root.querySelector<HTMLInputElement>(`.${p}-hue`)!,
      alpha: root.querySelector<HTMLInputElement>(`.${p}-alpha`) ?? undefined,
      preview: root.querySelector<HTMLDivElement>(`.${p}-preview`)!,
      fields: {
        hex: root.querySelector<HTMLInputElement>(`.${p}-hex`) ?? undefined,
        rgb: root.querySelector<HTMLInputElement>(`.${p}-rgb`) ?? undefined,
        hsl: root.querySelector<HTMLInputElement>(`.${p}-hsl`) ?? undefined,
        css: root.querySelector<HTMLInputElement>(`.${p}-css`) ?? undefined
      },
      copyButtons: root.querySelectorAll<HTMLButtonElement>(`.${p}-copy`),
      swatches: root.querySelector<HTMLDivElement>(`.${p}-swatches`)!,
      gradientPanel: root.querySelector<HTMLDivElement>(`.${p}-gradient-panel`)!,
      gradientRail: root.querySelector<HTMLDivElement>(`.${p}-gradient-rail`)!,
      stops: root.querySelector<HTMLDivElement>(`.${p}-gradient-stops`)!,
      stopStatus: root.querySelector<HTMLDivElement>(`.${p}-stop-status`)!,
      angle: root.querySelector<HTMLInputElement>(`.${p}-angle`)!,
      addStop: root.querySelector<HTMLButtonElement>(`.${p}-add-stop`)!,
      removeStop: root.querySelector<HTMLButtonElement>(`.${p}-remove-stop`)!,
      eyedropper
    };
  }

  private bind(): void {
    this.listen(this.elements.hue, "input", () => this.updateColor({ h: Number(this.elements.hue.value) }));
    this.listen(this.elements.hue, "change", () => this.emit("commit"));
    const alpha = this.elements.alpha;
    if (alpha) {
      this.listen(alpha, "input", () => this.updateColor({ a: Number(alpha.value) / 100 }));
      this.listen(alpha, "change", () => this.emit("commit"));
    }
    if (this.elements.trigger) {
      this.listen(this.elements.trigger, "click", () => this.togglePopover());
      this.listen(document, "pointerdown", (event) => this.closePopoverOnOutside(event as PointerEvent));
      this.listen(document, "keydown", (event) => this.closePopoverOnEscape(event as KeyboardEvent));
    }
    this.listen(this.elements.sv, "pointerdown", (event) => this.dragSv(event as PointerEvent));
    this.listen(this.elements.sv, "keydown", (event) => this.keySv(event as KeyboardEvent));
    FIELD_ORDER.forEach((field) => this.bindField(field));
    this.elements.copyButtons.forEach((button) => {
      this.listen(button, "click", () => void this.copyValue(button));
    });
    this.listen(document, "pointerdown", (event) => this.deselectStop(event as PointerEvent));
    this.listen(this.elements.addStop, "click", () => this.addStop());
    this.listen(this.elements.removeStop, "pointerdown", (event) => event.stopPropagation());
    this.listen(this.elements.removeStop, "click", () => this.removeStop());
    this.listen(this.elements.angle, "change", () => {
      const angle = this.elements.angle.valueAsNumber; // NaN when empty or not a number
      if (!Number.isFinite(angle)) {
        this.sync();
        return;
      }
      this.mode = "gradient";
      this.gradient = normalizeGradient({ ...this.gradient, angle });
      this.sync();
      this.emit("change");
      this.emit("commit");
    });
    this.listen(this.elements.gradientRail, "click", (event) => this.addStopAt(event as MouseEvent));
    this.options.swatches.forEach((swatch) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `${this.options.classPrefix}-swatch`;
      button.style.background = swatch;
      button.setAttribute("aria-label", `Use ${swatch}`);
      button.addEventListener("click", () => {
        this.setActiveColor(parseColor(swatch));
        this.emit("change");
        this.emit("commit");
      });
      this.elements.swatches.append(button);
    });
  }

  private bindField(field: OutputField): void {
    const input = this.elements.fields[field];
    if (!input) return;
    // The CSS field holds the whole value (color or gradient); the others edit only the active color.
    const apply = field === "css" ? () => this.applyInput(input.value) : () => this.applyColorInput(input.value);
    this.listen(input, "change", apply);
  }

  private togglePopover(): void {
    if (this.isOpen) this.closePopover();
    else this.openPopover();
  }

  private openPopover(): void {
    if (this.options.inline || this.isOpen) return;
    this.isOpen = true;
    this.elements.root.hidden = false;
    this.placePopover();
    this.trackPopover();
    this.elements.trigger?.setAttribute("aria-expanded", "true");
    this.emit("open");
  }

  /**
   * While open, re-places the popover when the page scrolls (in any scroll container), the
   * window resizes, or the picker changes size (e.g. the gradient panel appears). At most once
   * per frame.
   */
  private trackPopover(): void {
    let frame = 0;
    const update = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        this.placePopover();
      });
    };
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, { capture: true, passive: true });
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
    observer?.observe(this.elements.root);
    this.stopTrackingPopover = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, { capture: true });
      observer?.disconnect();
      this.stopTrackingPopover = undefined;
    };
  }

  /**
   * Opens below the trigger, left-aligned, unless that runs off the viewport: then it aligns to
   * the trigger's right edge and/or opens above, when that fits better.
   */
  private placePopover(): void {
    const p = this.options.classPrefix;
    const { root, trigger } = this.elements;
    if (!trigger) return;
    root.classList.remove(`${p}-picker--align-end`, `${p}-picker--above`);
    const anchor = trigger.getBoundingClientRect();
    const picker = root.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    const gap = picker.top - anchor.bottom;

    const overflowRight = picker.right - clientWidth;
    const overflowLeftIfEnd = picker.width - anchor.right;
    if (overflowRight > 0 && overflowLeftIfEnd < overflowRight) root.classList.add(`${p}-picker--align-end`);

    const fitsAbove = anchor.top - gap - picker.height >= 0;
    if (picker.bottom > clientHeight && fitsAbove) root.classList.add(`${p}-picker--above`);
  }

  private closePopover(): void {
    if (this.options.inline || !this.isOpen) return;
    this.isOpen = false;
    this.stopTrackingPopover?.();
    this.elements.root.hidden = true;
    this.elements.trigger?.setAttribute("aria-expanded", "false");
    this.emit("close");
  }

  private closePopoverOnOutside(event: PointerEvent): void {
    if (!this.isOpen) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (this.elements.root.contains(target) || this.elements.trigger?.contains(target)) return;
    this.closePopover();
  }

  private closePopoverOnEscape(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    this.closePopover();
  }

  private sync(): void {
    const p = this.options.classPrefix;
    const hsva = this.hsva;
    this.elements.root.classList.toggle(`${p}-picker--gradient`, this.mode === "gradient");
    this.elements.gradientPanel.hidden = this.mode !== "gradient";
    this.elements.sv.style.backgroundColor = `hsl(${hsva.h}, 100%, 50%)`;
    this.elements.svHandle.style.left = `${hsva.s}%`;
    this.elements.svHandle.style.top = `${100 - hsva.v}%`;
    this.elements.hue.value = String(Math.round(hsva.h));
    this.elements.preview.style.setProperty("--_gb-preview-color", formatColor(this.color, "css"));
    if (this.elements.triggerSwatch) this.elements.triggerSwatch.style.background = this.getValue();
    if (this.elements.triggerValue) this.elements.triggerValue.textContent = this.getValue();
    if (this.elements.trigger) this.elements.trigger.setAttribute("aria-label", `Open color picker, current value ${this.getValue()}`);
    if (this.elements.fields.hex) this.elements.fields.hex.value = formatColor(this.color, "hex");
    if (this.elements.fields.rgb) this.elements.fields.rgb.value = formatColor(this.color, "rgb");
    if (this.elements.fields.hsl) this.elements.fields.hsl.value = formatColor(this.color, "hsl");
    if (this.elements.fields.css) this.elements.fields.css.value = this.getValue();
    this.elements.angle.value = String(Math.round(this.gradient.angle));
    if (this.elements.alpha) {
      const { r, g, b } = this.color;
      this.elements.alpha.value = String(Math.round(this.color.a * 100));
      this.elements.alpha.style.setProperty("--_gb-alpha-color", `rgb(${r}, ${g}, ${b})`);
    }
    this.elements.sv.setAttribute("aria-valuetext", `saturation ${Math.round(hsva.s)}%, brightness ${Math.round(hsva.v)}%`);
    this.elements.gradientRail.style.background = gradientBackground(this.gradient);
    this.elements.gradientRail.setAttribute("aria-label", this.getGradientRailLabel());
    this.elements.stopStatus.textContent = this.getStopStatusText();
    this.renderStops();
  }

  private renderStops(): void {
    // Buttons are rebuilt on every sync, so carry keyboard focus over to the selected stop.
    const hadFocus = this.elements.stops.contains(document.activeElement);
    this.elements.stops.innerHTML = "";
    this.gradient.stops.forEach((stop, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `${this.options.classPrefix}-gradient-stop`;
      button.style.left = `${stop.position}%`;
      button.style.background = formatColor(stop.color, "css");
      const isSelected = this.isStopSelected && index === this.selectedStop;
      const selectionText = isSelected ? "selected" : "not selected";
      button.setAttribute("aria-label", `Gradient stop ${index + 1}, ${selectionText}`);
      button.setAttribute("aria-valuemin", "0");
      button.setAttribute("aria-valuemax", "100");
      button.setAttribute("aria-valuenow", String(Math.round(stop.position)));
      button.setAttribute("aria-valuetext", `${Math.round(stop.position)}%, ${selectionText}`);
      button.setAttribute("role", "slider");
      if (isSelected) button.classList.add(`${this.options.classPrefix}-gradient-stop--active`);
      if (isSelected && this.stopDeletePreview) button.classList.add(`${this.options.classPrefix}-gradient-stop--delete`);
      button.addEventListener("pointerdown", (event) => this.dragStop(event, index));
      button.addEventListener("click", () => this.selectStop(index));
      button.addEventListener("keydown", (event) => this.keyStop(event, index));
      this.elements.stops.append(button);
    });
    if (hadFocus) {
      const selected = this.elements.stops.children[this.selectedStop] as HTMLButtonElement | undefined;
      selected?.focus({ preventScroll: true });
    }
  }

  private getGradientRailLabel(): string {
    if (!this.isStopSelected) return "Gradient rail, no stop selected";
    return `Gradient rail, stop ${this.selectedStop + 1} selected`;
  }

  private getStopStatusText(): string {
    if (!this.isStopSelected) return "No gradient stop selected.";
    const stop = this.gradient.stops[this.selectedStop];
    return `Gradient stop ${this.selectedStop + 1} selected at ${Math.round(stop.position)}%.`;
  }

  /** Returns false (and emits nothing) when the clamped result equals the current color. */
  private updateColor(partial: Partial<HsvaColor>): boolean {
    const previous = this.hsva;
    const next = { ...previous, ...partial };
    const hsva: HsvaColor = {
      h: clamp(next.h, 0, 360),
      s: clamp(next.s, 0, 100),
      v: clamp(next.v, 0, 100),
      a: clamp(next.a, 0, 1)
    };
    this.setActiveColor(hsvaToRgba(hsva), hsva);
    const current = this.hsva; // setColor may have changed it (alpha: false)
    if (current.h === previous.h && current.s === previous.s && current.v === previous.v && current.a === previous.a) {
      return false;
    }
    this.emit("change");
    return true;
  }

  /**
   * Updates the current color. When `hsva` is omitted it is derived from `color`,
   * keeping the previous hue (and saturation) where RGB can't express them.
   */
  private setColor(color: RgbaColor, hsva: HsvaColor = this.hsvaFrom(color)): void {
    if (this.options.alpha) {
      this.color = color;
      this.hsva = hsva;
    } else {
      this.color = { ...color, a: 1 };
      this.hsva = { ...hsva, a: 1 };
    }
  }

  /** With `alpha: false`, incoming gradients are made opaque too. */
  private acceptGradient(gradient: LinearGradient): LinearGradient {
    if (this.options.alpha) return gradient;
    return { ...gradient, stops: gradient.stops.map((stop) => ({ ...stop, color: { ...stop.color, a: 1 } })) };
  }

  private hsvaFrom(color: RgbaColor): HsvaColor {
    const next = rgbaToHsva(color);
    if (next.v === 0) return { ...next, h: this.hsva.h, s: this.hsva.s };
    if (next.s === 0) return { ...next, h: this.hsva.h };
    return next;
  }

  private setActiveColor(color: RgbaColor, hsva?: HsvaColor): void {
    this.setColor(color, hsva);
    if (this.mode === "gradient" && this.isStopSelected) {
      // Only the color changes, so the stop order (and selectedStop) stays the same.
      const stops = [...this.gradient.stops];
      stops[this.selectedStop] = { ...stops[this.selectedStop], color: this.color };
      this.gradient = normalizeGradient({ ...this.gradient, stops });
    }
    this.sync();
  }

  private selectStop(index: number): void {
    this.mode = "gradient";
    this.selectedStop = clamp(index, 0, this.gradient.stops.length - 1);
    this.isStopSelected = true;
    this.setColor(this.gradient.stops[this.selectedStop].color);
    this.sync();
  }

  private addStop(): void {
    this.mode = "gradient";
    const position = 50;
    this.selectedStop = this.placeStop({ color: this.getGradientColorAt(position), position });
    this.isStopSelected = true;
    this.setColor(this.gradient.stops[this.selectedStop].color);
    this.sync();
    this.emit("change");
    this.emit("commit");
  }

  private addStopAt(event: MouseEvent): void {
    const target = event.target;
    if (target instanceof Element && target.closest(`.${this.options.classPrefix}-gradient-stop`)) return;
    const position = this.getGradientPosition(event);
    this.mode = "gradient";
    this.selectedStop = this.placeStop({ color: this.getGradientColorAt(position), position });
    this.isStopSelected = true;
    this.setColor(this.gradient.stops[this.selectedStop].color);
    this.sync();
    this.emit("change");
    this.emit("commit");
  }

  private removeStop(): void {
    if (!this.isStopSelected || this.gradient.stops.length <= 2) return;
    const stops = this.gradient.stops.filter((_, index) => index !== this.selectedStop);
    this.gradient = normalizeGradient({ ...this.gradient, stops });
    this.selectedStop = clamp(this.selectedStop, 0, this.gradient.stops.length - 1);
    this.isStopSelected = true;
    this.setColor(this.gradient.stops[this.selectedStop].color);
    this.sync();
    this.emit("change");
    this.emit("commit");
  }

  private deselectStop(event: PointerEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest(`.${this.options.classPrefix}-gradient-stop`)) return;
    if (target.closest(`.${this.options.classPrefix}-picker`) && target.closest("button, input, [role='slider']")) return;
    if (!this.isStopSelected) return;
    this.isStopSelected = false;
    this.stopDeletePreview = false;
    this.elements.root.classList.remove(`${this.options.classPrefix}-picker--delete-stop`);
    this.sync();
  }

  private dragSv(event: PointerEvent): void {
    if (event.button !== 0) return; // primary button / touch / pen tip only
    event.preventDefault();
    const move = (pointer: PointerEvent) => {
      const rect = this.elements.sv.getBoundingClientRect();
      const s = clamp(((pointer.clientX - rect.left) / rect.width) * 100, 0, 100);
      const v = clamp(100 - ((pointer.clientY - rect.top) / rect.height) * 100, 0, 100);
      if (this.updateColor({ s, v })) changed = true;
    };
    let changed = false;
    move(event);
    this.trackPointer(event, move, () => {
      if (changed) this.emit("commit");
    });
  }

  private dragStop(event: PointerEvent, index: number): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.selectStop(index);
    let moved = false;
    const move = (pointer: PointerEvent) => {
      this.stopDeletePreview = this.gradient.stops.length > 2 && this.isOutsideGradientRail(pointer);
      this.elements.root.classList.toggle(`${this.options.classPrefix}-picker--delete-stop`, this.stopDeletePreview);
      const changed = this.moveSelectedStop(this.getGradientPosition(pointer));
      this.sync(); // the delete preview may have changed even if the stop didn't move
      if (changed) {
        moved = true;
        this.emit("change");
      }
    };
    this.trackPointer(event, move, (pointer, cancelled) => {
      this.stopDeletePreview = false;
      this.elements.root.classList.remove(`${this.options.classPrefix}-picker--delete-stop`);
      // A cancelled drag (touch turned into a scroll, OS gesture, ...) never removes the stop.
      if (!cancelled && this.gradient.stops.length > 2 && this.isOutsideGradientRail(pointer)) {
        this.removeStop();
        return;
      }
      this.sync();
      if (moved) this.emit("commit");
    });
  }

  // Follows one pointer until it is released or cancelled. Only one drag runs at a time, and
  // destroy() ends it without calling `end`, so no events fire after the picker is gone.
  private trackPointer(
    start: PointerEvent,
    move: (pointer: PointerEvent) => void,
    end: (pointer: PointerEvent, cancelled: boolean) => void
  ): void {
    this.endDrag?.();
    const id = start.pointerId;
    const onMove = (pointer: PointerEvent) => {
      if (pointer.pointerId === id) move(pointer);
    };
    const finish = (pointer: PointerEvent, cancelled: boolean) => {
      if (pointer.pointerId !== id) return;
      stop();
      end(pointer, cancelled);
    };
    const onUp = (pointer: PointerEvent) => finish(pointer, false);
    const onCancel = (pointer: PointerEvent) => finish(pointer, true);
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      this.endDrag = undefined;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    this.endDrag = stop;
  }

  private getGradientPosition(event: MouseEvent | PointerEvent): number {
    const rect = this.elements.stops.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100);
  }

  private getGradientColorAt(position: number): RgbaColor {
    const stops = normalizeGradient(this.gradient).stops;
    const rightIndex = stops.findIndex((stop) => stop.position >= position);
    if (rightIndex === -1) return { ...stops[stops.length - 1].color };
    if (rightIndex === 0) return { ...stops[0].color };

    const left = stops[rightIndex - 1];
    const right = stops[rightIndex];
    const span = right.position - left.position;
    const amount = span === 0 ? 0 : (position - left.position) / span;
    return {
      r: Math.round(left.color.r + (right.color.r - left.color.r) * amount),
      g: Math.round(left.color.g + (right.color.g - left.color.g) * amount),
      b: Math.round(left.color.b + (right.color.b - left.color.b) * amount),
      a: left.color.a + (right.color.a - left.color.a) * amount
    };
  }

  private isOutsideGradientRail(event: PointerEvent): boolean {
    const rect = this.elements.gradientRail.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  }

  private keySv(event: KeyboardEvent): void {
    const { s, v } = this.hsva;
    const step = event.shiftKey ? 10 : 1;
    let partial: Partial<HsvaColor>;
    if (event.key === "ArrowRight") partial = { s: s + step };
    else if (event.key === "ArrowLeft") partial = { s: s - step };
    else if (event.key === "ArrowUp") partial = { v: v + step };
    else if (event.key === "ArrowDown") partial = { v: v - step };
    else return;
    event.preventDefault(); // even at an edge, so the page doesn't scroll instead
    if (this.updateColor(partial)) this.emit("commit");
  }

  private keyStop(event: KeyboardEvent, index: number): void {
    const step = event.shiftKey ? 10 : 1;
    if (!["ArrowLeft", "ArrowRight", "Delete", "Backspace"].includes(event.key)) return;
    event.preventDefault();
    this.selectStop(index);
    if (event.key === "Delete" || event.key === "Backspace") {
      this.removeStop();
      return;
    }
    const delta = event.key === "ArrowRight" ? step : -step;
    if (!this.moveSelectedStop(this.gradient.stops[this.selectedStop].position + delta)) return;
    this.sync();
    this.emit("change");
    this.emit("commit");
  }

  private applyInput(value: string): void {
    try {
      this.setValue(value);
      this.emit("commit");
    } catch {
      this.sync();
    }
  }

  /** Applies a color typed into the HEX/RGB/HSL fields without leaving gradient mode. */
  private applyColorInput(value: string): void {
    let color: RgbaColor;
    try {
      color = parseColor(value);
    } catch {
      this.sync();
      return;
    }
    this.setActiveColor(color);
    this.emit("change");
    this.emit("commit");
  }

  private async copyValue(button: HTMLButtonElement): Promise<void> {
    const target = button.dataset.copy as OutputField | undefined;
    if (!target) return;
    const input = this.elements.fields[target];
    if (!input) return;
    const value = input.value;
    try {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(value);
        } catch {
          this.copyWithTextarea(value);
        }
      } else {
        this.copyWithTextarea(value);
      }
      this.showCopyFeedback(button, true);
    } catch {
      this.showCopyFeedback(button, false);
    }
  }

  private copyWithTextarea(value: string): void {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-1000px";
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    if (!copied) throw new Error("Copy command failed.");
  }

  private showCopyFeedback(button: HTMLButtonElement, copied: boolean): void {
    button.innerHTML = copied ? checkIcon() : copyIcon();
    button.classList.toggle(`${this.options.classPrefix}-copy--copied`, copied);
    window.setTimeout(() => {
      button.innerHTML = copyIcon();
      button.classList.remove(`${this.options.classPrefix}-copy--copied`);
    }, 1200);
  }

  private createEyedropperButton(parent: HTMLElement): HTMLButtonElement | undefined {
    if (!this.options.eyedropper) return undefined;
    if (!("EyeDropper" in window)) return undefined;
    const button = document.createElement("button");
    button.type = "button";
    button.className = `${this.options.classPrefix}-eyedropper`;
    button.textContent = "Eyedropper";
    button.title = "Pick a color from the screen";
    button.setAttribute("aria-label", "Pick a color from the screen");
    button.addEventListener("click", async () => {
      const EyeDropperCtor = (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
      button.disabled = true;
      button.textContent = "Picking...";
      try {
        const result = await new EyeDropperCtor().open();
        this.setActiveColor(parseColor(result.sRGBHex));
        this.emit("change");
        this.emit("commit");
      } catch (error) {
        if ((error as DOMException).name !== "AbortError") {
          button.textContent = "Unavailable";
          window.setTimeout(() => {
            button.textContent = "Eyedropper";
          }, 1200);
        }
      } finally {
        button.disabled = false;
        if (button.textContent === "Picking...") button.textContent = "Eyedropper";
      }
    });
    parent.append(button);
    return button;
  }

  private listen(target: EventTarget, type: string, listener: EventListener): void {
    target.addEventListener(type, listener);
    this.cleanups.push(() => target.removeEventListener(type, listener));
  }

  private emit(event: GradientBroEvent): void {
    const value = this.getValue();
    this.emitter.emit(event, value, this);
    if (event === "change") this.options.onChange?.(value, this);
    if (event === "commit") this.options.onCommit?.(value, this);
  }

  /**
   * Inserts `stop` into the sorted gradient (replacing the stop at `replace`, if given) and returns its index.
   * Among stops at the same position it goes last when `afterTies` is true and first otherwise, so a stop
   * that moves onto a neighbour keeps going in the direction it was moving.
   */
  private placeStop(stop: GradientStop, replace = -1, afterTies = true): number {
    const position = clamp(stop.position, 0, 100);
    const stops = this.gradient.stops.filter((_, index) => index !== replace);
    const index = stops.filter((other) => (afterTies ? other.position <= position : other.position < position)).length;
    stops.splice(index, 0, { ...stop, position });
    // `stops` is already sorted and Array#sort is stable, so normalizing keeps this order.
    this.gradient = normalizeGradient({ ...this.gradient, stops });
    return index;
  }

  /** Returns false when the clamped position equals the current one. */
  private moveSelectedStop(position: number): boolean {
    const stop = this.gradient.stops[this.selectedStop];
    const next = clamp(position, 0, 100);
    if (next === stop.position) return false;
    this.selectedStop = this.placeStop({ ...stop, position: next }, this.selectedStop, next > stop.position);
    return true;
  }
}

function el<T extends keyof HTMLElementTagNameMap>(tag: T, className: string): HTMLElementTagNameMap[T] {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function copyIcon(): string {
  return `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2"></rect>
      <path d="M5 15V6a1 1 0 0 1 1-1h9"></path>
    </svg>
  `;
}

function checkIcon(): string {
  return `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 6 9 17l-5-5"></path>
    </svg>
  `;
}
