/** One-press changes to a finished free picture. The server holds the words each one sends to the model. */
export const MOVES = ["night", "closer", "angle", "setting", "light"] as const;
export type Move = (typeof MOVES)[number];
export const isMove = (v: unknown): v is Move => MOVES.includes(v as Move);
