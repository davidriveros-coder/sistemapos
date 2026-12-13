/** Tipos y cálculos de la caja. */

export const KG_BUTTONS = [1, 2, 3, 5];
export type Branch = "mascotas" | "minimarket";

export const PAYMENT_METHODS = [
  { id: "efectivo", label: "Efectivo" },
  { id: "debito", label: "Débito" },
  { id: "credito", label: "Crédito" },
  { id: "transferencia", label: "Transferencia" },
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]["id"];

/** Algo que se puede vender: un producto por peso, o un formato (unidad o saco). */
export type Item = {
  product_id: string;
  format_id: string | null;
  name: string;
  brand: string;
  label: string | null;
  branch: Branch;
  category: string | null;
  species: "perro" | "gato" | null;
  by_weight: boolean;
  price: number | null; // por kg o por unidad
  stock: number; // kg o unidades
  barcode: string | null;
  net_cost: number | null; // sin IVA
  min_stock: number | null;
  web_visible: boolean;
  active: boolean;
};

export type SaleItem =
  | { mode: "granel"; product_id: string; kg: number; unit_price: number }
  | { mode: "saco"; product_id: string; format_id: string; units: number; unit_price: number };

export type Line = { key: string; quantity: number }; // kg o unidades

export type PendingSale = {
  id: string;
  items: SaleItem[];
  method: PaymentMethod;
  total: number;
  soldAt: string;
  /** La base la rechazó: hay que revisarla. */
  error?: string;
};

export const itemKey = (i: { product_id: string; format_id: string | null }) => i.format_id ?? i.product_id;

export function itemName(i: Item): string {
  const brand = i.brand && !i.name.includes(i.brand) ? ` ${i.brand}` : "";
  const label = i.label && i.label !== "Unidad" ? ` · ${i.label}` : "";
  return `${i.name}${brand}${label}`;
}

/** Total en CLP de una línea (por peso se redondea al peso chileno). */
export function lineTotal(price: number, quantity: number): number {
  return Math.round(Math.round(price * quantity * 1000) / 1000);
}

export function toSaleItem(item: Item, quantity: number): SaleItem {
  return item.format_id
    ? { mode: "saco", product_id: item.product_id, format_id: item.format_id, units: quantity, unit_price: item.price! }
    : { mode: "granel", product_id: item.product_id, kg: quantity, unit_price: item.price! };
}

/** Descuenta del stock guardado lo vendido que todavía no se envía. */
export function applyPending(items: Item[], pending: PendingSale[]): Item[] {
  if (pending.length === 0) return items;
  const sold = new Map<string, number>();
  for (const sale of pending) {
    for (const i of sale.items) {
      const key = i.mode === "saco" ? i.format_id : i.product_id;
      sold.set(key, (sold.get(key) ?? 0) + (i.mode === "saco" ? i.units : i.kg));
    }
  }
  return items.map((i) => {
    const n = sold.get(itemKey(i));
    return n ? { ...i, stock: Math.round((i.stock - n) * 1000) / 1000 } : i;
  });
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function findByCode(items: Item[], code: string): Item | undefined {
  return items.find((i) => i.barcode === code);
}

/** Busca por palabras sueltas, sin importar tildes. */
export function searchItems(items: Item[], text: string, limit = 8): Item[] {
  const words = plain(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const found: Item[] = [];
  for (const item of items) {
    const haystack = plain(`${itemName(item)} ${item.category ?? ""}`);
    if (words.every((w) => haystack.includes(w))) found.push(item);
    if (found.length === limit) break;
  }
  return found;
}

export function minStock(i: Item): number {
  return i.min_stock ?? (i.by_weight ? 1 : 3);
}

/** Lee "2,5" o "2.5" como 2.5. Vacío o no numérico: NaN. */
export function parseDecimal(text: string): number {
  return text.trim() === "" ? NaN : Number(text.trim().replace(",", "."));
}

/** Pesos: "$12.990" → 12990. Vacío: NaN. */
export function parseMoney(text: string): number {
  const clean = text.replace(/[$.\s]/g, "");
  return /^\d+$/.test(clean) ? Number(clean) : NaN;
}

/** UUID que también funciona fuera de https. */
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
