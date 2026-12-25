/** Pictures made on this site with the free Fast model, and the words that made them. */
export type Shot = {
  file: string;
  name: string;
  /** Finishes the headline: "Make …". */
  make: string;
  prompt: string;
  /** Two colours from the picture, for the light behind the box. */
  light: [string, string];
};

export const SHOTS: Shot[] = [
  {
    file: "perfume",
    name: "Perfume ad",
    make: "a perfume ad",
    prompt: "Amber glass perfume bottle half sunk in rippling water at sunset, deep orange light, plain unlabelled bottle, luxury product photo",
    light: ["#f08a3c", "#a8432a"],
  },
  {
    file: "rickshaw",
    name: "Film still",
    make: "a film still",
    prompt: "Green and yellow auto rickshaw on a rainy night street, neon reflections in pink and teal, cinematic still, no readable text",
    light: ["#e0508f", "#1fa39a"],
  },
  {
    file: "mango",
    name: "Ice cream ad",
    make: "an ice cream ad",
    prompt: "Mango slices and a scoop of ice cream with a splash of milk frozen in air, bright yellow background, food photo",
    light: ["#f2d21b", "#ef8f1a"],
  },
  {
    file: "pen",
    name: "Pen review",
    make: "a pen review",
    prompt: "Make a UGC video of a pen",
    light: ["#d9b98a", "#2467c9"],
  },
  {
    file: "sneaker",
    name: "Sneaker launch",
    make: "a sneaker launch",
    prompt: "Plain red running shoe mid-air, burst of red and orange powder, dark studio, high speed product photo, no logo",
    light: ["#ee3d3d", "#e8803a"],
  },
  {
    file: "earbuds",
    name: "Product photo",
    make: "a product photo",
    prompt: "White wireless earbuds resting on wet green moss with dew drops, soft morning light, macro product photo, no logo",
    light: ["#a9c26a", "#3f7f46"],
  },
];
