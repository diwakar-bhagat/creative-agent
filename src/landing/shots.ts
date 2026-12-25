/** Pictures made on this site with the free Fast model, and words that make one like it. */
export type Shot = {
  file: string;
  name: string;
  prompt: string;
  /** Two colours from the picture, for the light behind the box. */
  light: [string, string];
};

export const SHOTS: Shot[] = [
  {
    file: "perfume",
    name: "Perfume ad",
    prompt: "Amber glass perfume bottle half sunk in rippling water at sunset, deep orange light, plain unlabelled bottle, luxury product photo",
    light: ["#f08a3c", "#a8432a"],
  },
  {
    file: "rickshaw",
    name: "Film still",
    prompt: "Green and yellow auto rickshaw on a rainy night street, neon reflections in pink and teal, cinematic still, no readable text",
    light: ["#e0508f", "#1fa39a"],
  },
  {
    file: "mango",
    name: "Ice cream ad",
    prompt: "Mango slices and a scoop of ice cream with a splash of milk frozen in air, bright yellow background, food photo",
    light: ["#f2d21b", "#ef8f1a"],
  },
  {
    file: "pen",
    name: "Pen review",
    prompt: "Close-up of a fountain pen leaving a blot of blue ink on cream paper, held in one hand, warm window light",
    light: ["#d9b98a", "#2467c9"],
  },
  {
    file: "sneaker",
    name: "Sneaker launch",
    prompt: "Plain red running shoe mid-air, burst of red and orange powder, dark studio, high speed product photo, no logo",
    light: ["#ee3d3d", "#e8803a"],
  },
  {
    file: "earbuds",
    name: "Product photo",
    prompt: "White wireless earbuds resting on wet green moss with dew drops, soft morning light, macro product photo, no logo",
    light: ["#a9c26a", "#3f7f46"],
  },
];
