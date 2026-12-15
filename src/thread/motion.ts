/** One curve and duration for the progress-card → result morph (emil-design-eng: strong ease-out, under 300ms). */
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
export const MORPH = { layout: { duration: 0.25, ease: EASE_OUT } };
