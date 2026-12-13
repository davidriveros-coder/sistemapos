import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { adjustStock, loadMovements, saveProduct, stockEntry, type Movement } from "./api";
import { formatCLP, formatKg } from "./format";
import { findByCode, itemKey, itemName, newId, parseDecimal, parseMoney, searchItems, type Item } from "./pos";
import { IVA, salePrice } from "./pricing";
import { Button, CARD, Field, INPUT, ResultList, TextInput, stockText } from "./ui";

type Props = {
  active: boolean;
  online: boolean;
  items: Item[];
  reload: () => Promise<void>;
};

type View = { type: "search" } | { type: "item"; key: string } | { type: "new"; barcode: string; name: string; id: string };

export function ProductsScreen({ active, online, items, reload }: Props) {
  const [view, setView] = useState<View>({ type: "search" });
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [notice, setNotice] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const results = searchItems(items, query);
  const item = view.type === "item" ? items.find((i) => itemKey(i) === view.key) : undefined;

  useEffect(() => {
    if (active && view.type === "search") input.current?.focus();
  }, [active, view.type]);

  useEffect(() => {
    if (!active) return;
    function shortcut(event: KeyboardEvent) {
      if (event.key === "F6") {
        event.preventDefault();
        open({ type: "new", barcode: "", name: "", id: newId() });
      } else if (event.key === "Escape") {
        open({ type: "search" });
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [active]);

  function open(next: View) {
    setNotice("");
    setQuery("");
    setHighlight(0);
    setView(next);
  }

  const pick = (i: Item) => open({ type: "item", key: itemKey(i) });

  function keys(event: ReactKeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setHighlight((h) => Math.max(0, Math.min(h + delta, results.length - 1)));
      return;
    }
    if (event.key !== "Enter") return;
    event.preventDefault();
    const text = query.trim();
    if (!text) return;
    const scanned = findByCode(items, text);
    if (scanned) pick(scanned);
    else if (/^\d{4,}$/.test(text)) open({ type: "new", barcode: text, name: "", id: newId() });
    else if (results[highlight]) pick(results[highlight]);
    else open({ type: "new", barcode: "", name: text, id: newId() });
  }

  /** Guarda, actualiza la lista y vuelve a quedar listo para escanear. */
  async function done(message: string) {
    await reload();
    open({ type: "search" });
    setNotice(message);
  }

  if (!online) {
    return <p className={`${CARD} text-2xl`}>Para registrar productos o mercadería necesitas internet. Puedes seguir vendiendo (F1).</p>;
  }

  return (
    <div className="mx-auto max-w-3xl">
      {view.type === "search" ? (
        <>
          <input
            ref={input}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlight(0);
            }}
            onKeyDown={keys}
            placeholder="Escanea el código o escribe el nombre"
            aria-label="Buscar producto"
            className={INPUT}
          />
          <Button className="mt-3" onClick={() => open({ type: "new", barcode: "", name: "", id: newId() })}>
            Nuevo producto sin código (F6)
          </Button>
          {notice && (
            <p role="status" className="mt-3 rounded-2xl bg-success-soft p-4 text-xl font-semibold">
              {notice}
            </p>
          )}
          <ResultList items={results} selected={highlight} onPick={pick} />
        </>
      ) : (
        <>
          <Button className="mb-3" onClick={() => open({ type: "search" })}>
            ← Volver (Esc)
          </Button>
          {view.type === "new" ? (
            <ProductForm key={view.id} items={items} newProduct={view} onSaved={done} />
          ) : item ? (
            <ItemView key={view.key} items={items} item={item} onSaved={done} />
          ) : (
            <p>Ese producto ya no está en la lista.</p>
          )}
        </>
      )}
    </div>
  );
}

/** Envío de un formulario: bloquea el doble Enter y muestra el error. */
function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  const submit = (action: () => Promise<void>) => (event: FormEvent) => {
    event.preventDefault();
    void run(action);
  };
  const alert = error ? (
    <p role="alert" className="text-lg font-semibold text-accent-strong">
      {error}
    </p>
  ) : null;
  return { busy, submit, alert, fail: setError };
}

function marginSaved() {
  return localStorage.getItem("porvenir.margen") ?? "25";
}

/** Precio sugerido según el margen y aviso si queda bajo el costo. */
function PriceHelp({ cost, price, onUse }: { cost: number; price: number; onUse: (price: number) => void }) {
  const [margin, setMargin] = useState(marginSaved);
  const m = parseDecimal(margin) / 100;
  const suggested = cost > 0 && m >= 0 && m < 1 ? salePrice(cost / (1 + IVA), m) : 0;
  return (
    <div className="rounded-xl bg-beige p-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="w-32 text-base font-medium">
          Margen %
          <TextInput
            inputMode="decimal"
            value={margin}
            onChange={(e) => {
              setMargin(e.target.value);
              localStorage.setItem("porvenir.margen", e.target.value);
            }}
          />
        </label>
        {suggested > 0 ? (
          <Button onClick={() => onUse(suggested)}>Usar sugerido: {formatCLP(suggested)}</Button>
        ) : (
          <span className="pb-3 text-muted">Escribe el costo para sugerir un precio.</span>
        )}
      </div>
      {cost > 0 && price > 0 && price < cost && (
        <p role="alert" className="mt-2 text-lg font-semibold text-accent-strong">
          ⚠ El precio está bajo el costo: perderías {formatCLP(cost - price)}.
        </p>
      )}
    </div>
  );
}

/** El lector envía Enter: en el campo del código no debe guardar el formulario. */
const noEnter = (event: ReactKeyboardEvent) => {
  if (event.key === "Enter") event.preventDefault();
};

const grossCost = (i: Item) => (i.net_cost === null ? "" : String(Math.round(i.net_cost * (1 + IVA))));

function ProductForm({
  items,
  item,
  newProduct,
  onSaved,
}: {
  items: Item[];
  item?: Item;
  newProduct?: { barcode: string; name: string; id: string };
  onSaved: (message: string) => Promise<void>;
}) {
  const [name, setName] = useState(item?.name ?? newProduct?.name ?? "");
  const [branch, setBranch] = useState(item?.branch ?? "minimarket");
  const [species, setSpecies] = useState(item?.species ?? "perro");
  const [category, setCategory] = useState(item?.category ?? "");
  const [byWeight, setByWeight] = useState(item?.by_weight ?? false);
  const [cost, setCost] = useState(item ? grossCost(item) : "");
  const [price, setPrice] = useState(item?.price == null ? "" : String(item.price));
  const [stock, setStock] = useState("");
  const [barcode, setBarcode] = useState(item?.barcode ?? newProduct?.barcode ?? "");
  const [min, setMin] = useState(item?.min_stock == null ? "" : String(item.min_stock).replace(".", ","));
  const [web, setWeb] = useState(item?.web_visible ?? false);
  const [on, setOn] = useState(item && item.price !== null ? item.active : true);
  const { busy, submit, alert, fail } = useSubmit();
  // La forma de venta solo se elige al crear, o si el producto nunca tuvo precio.
  const canChooseSale = !item || (item.price === null && !item.format_id);
  const categories = [...new Set(items.filter((i) => i.branch === branch && i.category).map((i) => i.category!))].sort();

  const save = submit(async () => {
    const priceValue = parseMoney(price);
    const costValue = cost.trim() ? parseMoney(cost) : null;
    const stockValue = stock.trim() ? parseDecimal(stock) : 0;
    const minValue = min.trim() ? parseDecimal(min) : null;
    if (!name.trim()) return fail("Escribe el nombre.");
    if (!(priceValue > 0)) return fail("Escribe el precio de venta.");
    if (Number.isNaN(costValue)) return fail("El costo debe ser un número en pesos.");
    if (!(stockValue >= 0) || (!byWeight && !Number.isInteger(stockValue))) return fail("Revisa el stock inicial.");
    if (minValue !== null && !(minValue >= 0)) return fail("Revisa el stock mínimo.");
    await saveProduct({
      ...(item ? { product_id: item.product_id, format_id: item.format_id } : { id: newProduct!.id, initial_stock: stockValue }),
      name,
      branch,
      species: branch === "mascotas" ? species : null,
      category,
      by_weight: byWeight,
      price: priceValue,
      cost: costValue,
      barcode,
      min_stock: minValue,
      web_visible: web,
      active: on,
    });
    await onSaved(`Guardado: ${name}`);
  });

  return (
    <form onSubmit={save} className={`${CARD} space-y-3`}>
      <h2 className="font-display text-3xl font-semibold">{item ? "Editar datos" : "Producto nuevo"}</h2>
      <Field label="Nombre">
        <TextInput autoFocus={!item} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Choice label="Sección" value={branch} onChange={setBranch} options={[["minimarket", "Minimarket"], ["mascotas", "Mascotas"]]} />
      {branch === "mascotas" && (
        <Choice label="Para" value={species} onChange={setSpecies} options={[["perro", "Perro"], ["gato", "Gato"]]} />
      )}
      <Field label="Categoría">
        <TextInput list="categorias" value={category} onChange={(e) => setCategory(e.target.value)} />
        <datalist id="categorias">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
      {canChooseSale && (
        <Choice
          label="Se vende"
          value={byWeight ? "peso" : "unidad"}
          onChange={(v) => setByWeight(v === "peso")}
          options={[["unidad", "Por unidad"], ["peso", "Por peso (kg)"]]}
        />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`Costo${byWeight ? " por kg" : ""} (lo que pagaste, con IVA)`}>
          <TextInput inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value)} />
        </Field>
        <Field label={`Precio de venta${byWeight ? " por kg" : ""}`}>
          <TextInput inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
      </div>
      <PriceHelp cost={parseMoney(cost)} price={parseMoney(price)} onUse={(p) => setPrice(String(p))} />
      <div className="grid gap-3 sm:grid-cols-2">
        {!item && (
          <Field label={`Stock inicial (${byWeight ? "kg" : "unidades"})`}>
            <TextInput inputMode="decimal" value={stock} onChange={(e) => setStock(e.target.value)} />
          </Field>
        )}
        <Field label={`Avisar cuando queden (${byWeight ? "kg" : "unidades"})`}>
          <TextInput inputMode="decimal" placeholder={byWeight ? "1" : "3"} value={min} onChange={(e) => setMin(e.target.value)} />
        </Field>
      </div>
      <Field label="Código de barras (puede quedar vacío)">
        <TextInput value={barcode} onChange={(e) => setBarcode(e.target.value)} onKeyDown={noEnter} onFocus={(e) => e.target.select()} />
      </Field>
      <Check label="Mostrar en la tienda web" checked={web} onChange={setWeb} />
      {item && item.price !== null && <Check label="A la venta" checked={on} onChange={setOn} />}
      {alert}
      <Button type="submit" variant="primary" className="w-full" disabled={busy}>
        {busy ? "Guardando…" : "Guardar (Enter)"}
      </Button>
    </form>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-3 text-lg">
      <input type="checkbox" className="size-6" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="text-base font-medium">{label}</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {options.map(([id, text]) => (
          <Button key={id} aria-pressed={value === id} variant={value === id ? "selected" : "normal"} onClick={() => onChange(id)}>
            {text}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

function ItemView({ items, item, onSaved }: { items: Item[]; item: Item; onSaved: (message: string) => Promise<void> }) {
  // Sin precio todavía: primero hay que completar sus datos.
  const [tab, setTab] = useState<"entrada" | "datos" | "corregir" | "movimientos">(item.price === null ? "datos" : "entrada");
  const tabs = [
    ["entrada", "Llegó mercadería"],
    ["datos", "Editar datos"],
    ["corregir", "Corregir stock"],
    ["movimientos", "Entradas y salidas"],
  ] as const;
  return (
    <div className="space-y-3">
      <div className={CARD}>
        <p className="font-display text-3xl font-semibold">{itemName(item)}</p>
        <p className="text-xl">
          {item.price === null ? "Sin precio" : `${formatCLP(item.price)}${item.by_weight ? " por kg" : ""}`} · Stock: {stockText(item)}
        </p>
        <p className="text-muted">{item.barcode ? `Código ${item.barcode}` : "Sin código"}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {tabs.map(([id, text]) => (
          <Button
            key={id}
            aria-pressed={tab === id}
            variant={tab === id ? "selected" : "normal"}
            disabled={item.price === null && id !== "datos"}
            onClick={() => setTab(id)}
          >
            {text}
          </Button>
        ))}
      </div>
      {tab === "entrada" && <EntryForm item={item} onSaved={onSaved} />}
      {tab === "datos" && <ProductForm items={items} item={item} onSaved={onSaved} />}
      {tab === "corregir" && <AdjustForm item={item} onSaved={onSaved} />}
      {tab === "movimientos" && <Movements item={item} />}
    </div>
  );
}

function quantityOk(item: Item, value: number) {
  return value >= 0 && (item.by_weight || Number.isInteger(value));
}

function EntryForm({ item, onSaved }: { item: Item; onSaved: (message: string) => Promise<void> }) {
  const [id] = useState(newId);
  const [quantity, setQuantity] = useState("");
  const [cost, setCost] = useState(grossCost(item));
  const [price, setPrice] = useState(String(item.price));
  const { busy, submit, alert, fail } = useSubmit();
  const unit = item.by_weight ? "kg" : "unidades";

  const save = submit(async () => {
    const q = parseDecimal(quantity);
    if (!(q > 0) || !quantityOk(item, q)) return fail(`Escribe cuántas ${unit} llegaron.`);
    const costValue = cost.trim() ? parseMoney(cost) : null;
    const priceValue = parseMoney(price);
    if (Number.isNaN(costValue)) return fail("El costo debe ser un número en pesos.");
    if (!(priceValue > 0)) return fail("Escribe el precio de venta.");
    await stockEntry({
      p_id: id,
      p_product_id: item.product_id,
      p_format_id: item.format_id,
      p_quantity: q,
      // Solo se envía lo que cambió.
      p_cost: cost === grossCost(item) ? null : costValue,
      p_price: priceValue === item.price ? null : priceValue,
    });
    await onSaved(`Entraron ${quantity} ${unit} de ${itemName(item)}`);
  });

  return (
    <form onSubmit={save} className={`${CARD} space-y-3`}>
      <Field label={`Cantidad que llegó (${unit})`}>
        <TextInput autoFocus inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Costo (con IVA)">
          <TextInput inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value)} />
        </Field>
        <Field label="Precio de venta">
          <TextInput inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
      </div>
      <PriceHelp cost={parseMoney(cost)} price={parseMoney(price)} onUse={(p) => setPrice(String(p))} />
      {alert}
      <Button type="submit" variant="primary" className="w-full" disabled={busy}>
        {busy ? "Guardando…" : "Guardar entrada (Enter)"}
      </Button>
    </form>
  );
}

function AdjustForm({ item, onSaved }: { item: Item; onSaved: (message: string) => Promise<void> }) {
  const [id] = useState(newId);
  const [reason, setReason] = useState<"conteo" | "merma">("conteo");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const { busy, submit, alert, fail } = useSubmit();
  const unit = item.by_weight ? "kg" : "unidades";

  const save = submit(async () => {
    const q = parseDecimal(quantity);
    if (!quantityOk(item, q) || (reason === "merma" && q === 0)) return fail("Revisa la cantidad.");
    await adjustStock({
      p_id: id,
      p_product_id: item.product_id,
      p_format_id: item.format_id,
      p_reason: reason,
      p_quantity: q,
      p_note: note,
    });
    await onSaved(`Stock corregido: ${itemName(item)}`);
  });

  return (
    <form onSubmit={save} className={`${CARD} space-y-3`}>
      <Choice label="Motivo" value={reason} onChange={setReason} options={[["conteo", "Conteo"], ["merma", "Merma o pérdida"]]} />
      <Field label={reason === "conteo" ? `¿Cuántas ${unit} hay en realidad?` : `¿Cuántas ${unit} se perdieron?`}>
        <TextInput autoFocus inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </Field>
      <Field label="Nota (opcional)">
        <TextInput value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {alert}
      <Button type="submit" variant="primary" className="w-full" disabled={busy}>
        {busy ? "Guardando…" : "Guardar corrección (Enter)"}
      </Button>
    </form>
  );
}

const KINDS: Record<string, string> = { venta: "Venta", ingreso: "Entrada", ajuste: "Corrección", reverso: "Devolución" };

function Movements({ item }: { item: Item }) {
  const [list, setList] = useState<Movement[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    loadMovements(item.product_id, item.format_id).then(setList, (e: Error) => setError(e.message));
  }, [item.product_id, item.format_id]);

  let body: ReactNode;
  if (error) body = <p role="alert">{error}</p>;
  else if (!list) body = <p>Cargando…</p>;
  else if (list.length === 0) body = <p>Todavía no tiene movimientos.</p>;
  else
    body = (
      <table className="w-full text-left text-lg">
        <tbody>
          {list.map((m) => (
            <tr key={m.id} className="border-b border-line">
              <td className="py-1">{new Date(m.created_at).toLocaleString("es-CL")}</td>
              <td>{KINDS[m.kind] ?? m.kind}</td>
              <td className="text-right font-semibold">
                {m.quantity > 0 ? "+" : ""}
                {item.by_weight ? formatKg(m.quantity) : m.quantity}
              </td>
              <td className="pl-3 text-base text-muted">{m.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  return <div className={CARD}>{body}</div>;
}
