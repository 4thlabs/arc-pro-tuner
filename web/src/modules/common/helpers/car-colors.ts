/** The controllers' colors, by car: the powerbase does not send them, this is the order on the test track. */
export const CAR_COLORS = [
  { name: "rouge", css: "#e53935" },
  { name: "verte", css: "#43a047" },
  { name: "bleue", css: "#1e88e5" },
  { name: "jaune", css: "#fbc02d" },
  { name: "orange", css: "#fb8c00" },
  { name: "blanche", css: "#f2f2f2" },
] as const;

/** The color of car 1..6. */
export const carColor = (carId: number) => CAR_COLORS[(carId - 1) % CAR_COLORS.length] ?? CAR_COLORS[0];
