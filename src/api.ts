/** Conexión con Supabase. La base revisa permisos, precios y stock. */
import { createClient } from "@supabase/supabase-js";
import { readDisk, writeDisk } from "./disk";
import type { Item, PaymentMethod, PendingSale } from "./pos";

const supabase = createClient(
  import.meta.env.NEXT_PUBLIC_SUPABASE_URL,
  import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  {
    // Sin límite de tiempo, una red mala dejaría la caja esperando.
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }) },
  },
);

export type ErrorKind = "offline" | "auth" | "rejected";

export class ApiError extends Error {
  constructor(public kind: ErrorKind, message: string) {
    super(message);
  }
}

const MESSAGES: Record<string, string> = {
  PRECIO_CAMBIO: "Cambió un precio. Revisa la venta y cobra de nuevo.",
  NO_DISPONIBLE: "Un producto ya no está a la venta.",
  LINEA_INVALIDA: "Hay una cantidad que no es válida.",
  CANTIDAD_INVALIDA: "La cantidad no es válida.",
  PRECIO_INVALIDO: "El precio no es válido.",
  COSTO_INVALIDO: "El costo no es válido.",
  CODIGO_REPETIDO: "Ese código de barras ya está en otro producto.",
  CODIGO_INVALIDO: "El código debe tener entre 4 y 32 letras o números.",
  DATOS_INCOMPLETOS: "Faltan datos del producto.",
  FALTA_ESPECIE: "Indica si es para perro o gato.",
  FALTA_MOTIVO: "Escribe el motivo.",
  PRODUCTO_NO_EXISTE: "Ese producto ya no existe.",
};

type ServerError = { code?: string; message: string };

export function toApiError(error: ServerError): ApiError {
  const { code = "", message } = error;
  if (message.startsWith("NO_AUTORIZADO") || code === "42501" || code.startsWith("PGRST3")) {
    return new ApiError("auth", "Tienes que iniciar sesión de nuevo.");
  }
  if (code === "23505") return new ApiError("rejected", MESSAGES.CODIGO_REPETIDO);
  // P0001 = regla de la base; 22 y 23 = datos no válidos.
  if (code === "P0001" || code.startsWith("22") || code.startsWith("23")) {
    return new ApiError("rejected", MESSAGES[message.split(":")[0]] ?? `La base rechazó la operación (${message}).`);
  }
  if (code === "PGRST202") {
    return new ApiError("offline", "Falta aplicar la actualización de la base de datos.");
  }
  return new ApiError("offline", "Sin conexión.");
}

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw toApiError(error);
  return data as T;
}

// ---------- Sesión ----------

export type User = { id: string; email: string };

/** El último administrador que entró: permite abrir la caja sin internet. */
export const savedUser = () => readDisk<User | null>("usuario", null);

export async function signIn(email: string, password: string): Promise<User> {
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error || !data.user) {
    throw new ApiError("rejected", "No se pudo entrar. Revisa correo, contraseña e internet.");
  }
  const admin = await supabase.from("admin_users").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (!admin.data) {
    await supabase.auth.signOut({ scope: "local" });
    throw new ApiError("rejected", "Esta cuenta no tiene permiso para usar la caja.");
  }
  const user = { id: data.user.id, email: data.user.email ?? email };
  writeDisk("usuario", user);
  return user;
}

export async function signOut() {
  writeDisk("usuario", null);
  await supabase.auth.signOut({ scope: "local" });
}

// ---------- Datos ----------

export async function loadCatalog(): Promise<Item[]> {
  const items = await rpc<Item[]>("pos_catalog");
  return items.map((i) => ({
    ...i,
    stock: Number(i.stock),
    min_stock: i.min_stock == null ? null : Number(i.min_stock),
  }));
}

export type SaleResult = { order_number: number; total: number; review_note: string | null };

export async function sendSale(sale: PendingSale, offline: boolean): Promise<SaleResult> {
  const rows = await rpc<SaleResult[]>("create_pos_sale", {
    p_sale_id: sale.id,
    p_items: sale.items,
    p_payment_method: sale.method,
    p_expected_total: sale.total,
    p_offline: offline,
    p_sold_at: sale.soldAt,
  });
  return rows[0];
}

export type ProductInput = {
  id?: string;
  product_id?: string;
  format_id?: string | null;
  name: string;
  branch: string;
  category: string;
  species: string | null;
  by_weight: boolean;
  price: number;
  cost: number | null; // con IVA, lo que se pagó
  barcode: string;
  initial_stock?: number;
  min_stock: number | null;
  web_visible: boolean;
  active: boolean;
};

export const saveProduct = (p: ProductInput) => rpc("pos_save_product", { p });

export const stockEntry = (args: {
  p_id: string;
  p_product_id: string;
  p_format_id: string | null;
  p_quantity: number;
  p_cost: number | null;
  p_price: number | null;
}) => rpc("pos_stock_entry", args);

export const adjustStock = (args: {
  p_id: string;
  p_product_id: string;
  p_format_id: string | null;
  p_reason: "conteo" | "merma";
  p_quantity: number;
  p_note: string;
}) => rpc("pos_adjust_stock", args);

export const voidSale = (id: string, reason: string) => rpc("pos_void_sale", { p_sale_id: id, p_reason: reason });

export type Report = {
  methods: Partial<Record<PaymentMethod, { count: number; total: number }>>;
  profit: number;
  without_cost: number;
  web_total: number;
  sales: {
    id: string;
    order_number: number;
    paid_at: string;
    total: number;
    method: PaymentMethod;
    status: "entregado" | "anulado";
    offline: boolean;
    review_note: string | null;
    void_reason: string | null;
    seller: string | null;
    items: { name: string; label: string | null; mode: "granel" | "saco"; quantity: number; subtotal: number }[];
  }[];
};

export const loadReport = (from: string, to: string) => rpc<Report>("pos_report", { p_from: from, p_to: to });

export type Movement = { id: string; kind: string; quantity: number; note: string | null; created_at: string };

export async function loadMovements(productId: string, formatId: string | null): Promise<Movement[]> {
  const query = supabase
    .from("stock_movements")
    .select("id, kind, quantity, note, created_at")
    .eq("product_id", productId)
    .order("created_at", { ascending: false })
    .limit(100);
  const { data, error } = await (formatId ? query.eq("format_id", formatId) : query.is("format_id", null));
  if (error) throw toApiError(error);
  return data.map((m) => ({ ...m, quantity: Number(m.quantity) }));
}
