/**
 * Cálculo de precios de venta. Mismas fórmulas que el Excel de "módulo venta".
 * Costos netos (sin IVA); precios con IVA, redondeados hacia arriba a $10.
 * Márgenes, merma e IVA van como fracción (0.25 = 25%).
 */
export const IVA = 0.19;

/** Precio con IVA que deja el margen pedido sobre el precio neto. */
export function salePrice(netCost: number, margin: number, iva = IVA): number {
  const raw = (netCost / (1 - margin)) * (1 + iva);
  // El 1e-9 evita subir $10 por errores de decimales.
  return Math.ceil(raw / 10 - 1e-9) * 10;
}

/** Costo neto por kilo vendible al abrir un saco, descontando la merma. */
export function costPerKg(sackCost: number, sackKg: number, waste: number): number {
  return sackCost / (sackKg * (1 - waste));
}
