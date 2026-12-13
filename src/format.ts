/** Formatea pesos chilenos sin decimales: 12990 → "$12.990". */
export function formatCLP(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? "-" : "";
  const digits = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}$${digits}`;
}

/** Kilos con coma decimal chilena: 2.5 → "2,5 kg", 0.183 → "0,183 kg". */
export function formatKg(kg: number): string {
  const text = String(Math.round(kg * 1000) / 1000);
  return `${text.replace(".", ",")} kg`;
}
