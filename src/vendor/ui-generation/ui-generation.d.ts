// Types for the vendored transitions.dev UI generation runtime (ui-generation.js; see LICENSE.txt).
export interface GenerateRun {
  finished: Promise<void>;
  cancel(): void;
  element: HTMLElement;
}
export function generate(el: HTMLElement, options?: { variant?: string; mode?: string; duration?: number; delay?: number }): GenerateRun;
