import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { formatCLP, formatKg } from "./format";
import {
  PAYMENT_METHODS,
  findByCode,
  itemKey,
  itemName,
  lineTotal,
  newId,
  parseMoney,
  searchItems,
  toSaleItem,
  type Item,
  type Line,
  type PaymentMethod,
  type PendingSale,
} from "./pos";
import { Button, CARD, Dialog, Field, INPUT, ResultList, TextInput, useScanGuard } from "./ui";

export type ChargeOutcome = { ok: true; message: string } | { ok: false; message: string };

type Props = {
  active: boolean;
  items: Item[];
  onCharge: (sale: PendingSale) => Promise<ChargeOutcome>;
};

function beep() {
  const audio = new AudioContext();
  const tone = audio.createOscillator();
  tone.frequency.value = 220;
  tone.connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + 0.25);
  tone.onended = () => void audio.close();
}

export function SellScreen({ active, items, onCharge }: Props) {
  const [lines, setLines] = useState<Line[]>([]);
  const [selected, setSelected] = useState(0);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [weighing, setWeighing] = useState<Item | null>(null);
  const [paying, setPaying] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const sellable = items.filter((i) => i.active && i.price !== null);
  const byKey = new Map(sellable.map((i) => [itemKey(i), i]));
  const cart = lines.flatMap((l) => {
    const item = byKey.get(l.key);
    return item ? [{ ...l, item, total: lineTotal(item.price!, l.quantity) }] : [];
  });
  const total = cart.reduce((n, l) => n + l.total, 0);
  const current = Math.min(selected, cart.length - 1);
  const results = searchItems(sellable, query);
  const dialogOpen = weighing !== null || paying;

  useEffect(() => {
    if (active && !dialogOpen) input.current?.focus();
  }, [active, dialogOpen]);

  // Escribir o escanear en cualquier parte lleva al campo de búsqueda.
  useEffect(() => {
    if (!active || dialogOpen) return;
    function capture(event: KeyboardEvent) {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.key === "F9") {
        event.preventDefault();
        pay();
      } else if (event.target !== input.current && (event.key.length === 1 || event.key === "Enter")) {
        if (event.key === "Enter" && event.target instanceof HTMLButtonElement) return;
        input.current?.focus();
      }
    }
    window.addEventListener("keydown", capture);
    return () => window.removeEventListener("keydown", capture);
  });

  function setQuantity(key: string, quantity: number) {
    setNotice(null);
    setLines((all) => {
      if (quantity <= 0) return all.filter((l) => l.key !== key);
      if (all.some((l) => l.key === key)) return all.map((l) => (l.key === key ? { ...l, quantity } : l));
      return [...all, { key, quantity }];
    });
  }

  function add(item: Item) {
    setQuery("");
    setHighlight(0);
    if (item.by_weight) {
      setWeighing(item);
      return;
    }
    const key = itemKey(item);
    const found = cart.findIndex((l) => l.key === key);
    setQuantity(key, Math.min((cart[found]?.quantity ?? 0) + 1, 1000));
    setSelected(found >= 0 ? found : cart.length);
  }

  /** + y − sobre la línea elegida. */
  function step(delta: number) {
    const line = cart[current];
    if (!line) return;
    if (line.item.by_weight) setWeighing(line.item);
    else setQuantity(line.key, Math.min(line.quantity + delta, 1000));
  }

  function pay() {
    if (cart.length > 0) {
      setNotice(null);
      setPaying(true);
    }
  }

  function fail(text: string) {
    beep();
    setNotice({ text, error: true });
    setQuery("");
  }

  /** Enter: lo manda el lector al terminar un código, o el teclado. */
  function enter() {
    const text = query.trim();
    if (!text) return pay();
    const quantity = /^(?:\*(\d{1,3})|(\d{1,3})\*)$/.exec(text); // "12*" = 12 unidades
    if (quantity) {
      const line = cart[current];
      if (line && !line.item.by_weight) setQuantity(line.key, Number(quantity[1] ?? quantity[2]));
      setQuery("");
      return;
    }
    const scanned = findByCode(sellable, text);
    if (scanned) return add(scanned);
    if (/^\d{4,}$/.test(text)) {
      const unpriced = findByCode(items, text);
      return fail(
        unpriced
          ? `${itemName(unpriced)} no está a la venta. Revísalo en Productos (F2).`
          : `El código ${text} no está registrado. Regístralo en Productos (F2).`,
      );
    }
    if (results[highlight]) return add(results[highlight]);
    fail(`No se encontró "${text}".`);
  }

  function keys(event: ReactKeyboardEvent) {
    const empty = query === "";
    if (event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) enter();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const clamp = (n: number, length: number) => Math.max(0, Math.min(n + delta, length - 1));
      if (empty) setSelected(clamp(current, cart.length));
      else setHighlight((h) => clamp(h, results.length));
    } else if (empty && (event.key === "+" || event.key === "-")) {
      event.preventDefault();
      step(event.key === "+" ? 1 : -1);
    } else if (empty && event.key === "Delete") {
      if (cart[current]) setQuantity(cart[current].key, 0);
    } else if (event.key === "Escape") {
      setQuery("");
    }
  }

  async function charge(method: PaymentMethod, received: number | null) {
    const sale: PendingSale = {
      id: newId(),
      items: cart.map((l) => toSaleItem(l.item, l.quantity)),
      method,
      total,
      soldAt: new Date().toISOString(),
    };
    const outcome = await onCharge(sale);
    setPaying(false);
    if (outcome.ok) {
      setLines([]);
      setSelected(0);
      const change = received === null ? "" : ` · Vuelto ${formatCLP(received - sale.total)}`;
      setNotice({ text: `${outcome.message}${change}`, error: false });
    } else {
      beep();
      setNotice({ text: outcome.message, error: true });
    }
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_24rem]">
      <section>
        <input
          ref={input}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setHighlight(0);
          }}
          onKeyDown={keys}
          placeholder="Escanea el código o escribe el nombre"
          aria-label="Código de barras o nombre"
          className={INPUT}
        />
        {notice && (
          <p
            role="status"
            className={`mt-3 rounded-2xl p-4 text-2xl font-semibold ${notice.error ? "bg-accent-soft text-accent-strong" : "bg-success-soft"}`}
          >
            {notice.text}
          </p>
        )}
        <ResultList items={results} selected={highlight} onPick={add} />

        <ul className="mt-3 space-y-2" aria-label="Venta actual">
          {cart.map((l, n) => (
            <li
              key={l.key}
              aria-current={n === current}
              onClick={() => setSelected(n)}
              className={`flex flex-wrap items-center gap-3 rounded-2xl border-2 bg-surface p-3 text-xl ${n === current ? "border-accent" : "border-line"}`}
            >
              <span className="min-w-40 flex-1">{itemName(l.item)}</span>
              <Button tabIndex={-1} aria-label="Quitar uno" onClick={() => (l.item.by_weight ? setWeighing(l.item) : setQuantity(l.key, l.quantity - 1))}>
                −
              </Button>
              <span className="w-24 text-center font-semibold">{l.item.by_weight ? formatKg(l.quantity) : l.quantity}</span>
              <Button tabIndex={-1} aria-label="Agregar uno" onClick={() => (l.item.by_weight ? setWeighing(l.item) : setQuantity(l.key, l.quantity + 1))}>
                +
              </Button>
              <span className="w-28 text-right font-semibold">{formatCLP(l.total)}</span>
              <Button tabIndex={-1} onClick={() => setQuantity(l.key, 0)}>
                Quitar
              </Button>
            </li>
          ))}
        </ul>
      </section>

      <aside className={`${CARD} lg:sticky lg:top-4`}>
        <p className="text-muted">Total</p>
        <p className="font-display text-6xl font-semibold">{formatCLP(total)}</p>
        <Button variant="primary" className="mt-3 w-full py-4 text-2xl" disabled={cart.length === 0} onClick={pay}>
          Cobrar (F9)
        </Button>
        <ul className="mt-4 space-y-1 text-base text-muted">
          <li>Enter con el campo vacío: cobrar</li>
          <li>↑ ↓ : elegir una línea</li>
          <li>+ y − : cambiar cantidad</li>
          <li>12* y Enter: poner 12 unidades</li>
          <li>Supr: quitar la línea</li>
        </ul>
      </aside>

      {weighing && (
        <WeightDialog
          item={weighing}
          onClose={() => setWeighing(null)}
          onAccept={(kg) => {
            const key = itemKey(weighing);
            const found = cart.findIndex((l) => l.key === key);
            setQuantity(key, kg);
            setSelected(found >= 0 ? found : cart.length);
            setWeighing(null);
          }}
        />
      )}
      {paying && <PayDialog total={total} onClose={() => setPaying(false)} onPay={charge} />}
    </div>
  );
}

function WeightDialog({ item, onAccept, onClose }: { item: Item; onAccept: (kg: number) => void; onClose: () => void }) {
  const [grams, setGrams] = useState("");
  const [error, setError] = useState("");
  const value = /^\d+$/.test(grams) ? Number(grams) : 0;
  const valid = value > 0 && value <= 50000;
  useScanGuard(() => {
    setGrams("");
    setError("Escribe los gramos (no escanees aquí).");
  });
  return (
    <Dialog title={itemName(item)} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onAccept(value / 1000);
          else setError("Escribe un peso entre 1 y 50.000 gramos.");
        }}
      >
        <Field label={`Gramos (${formatCLP(item.price!)} por kg)`}>
          <TextInput autoFocus inputMode="numeric" value={grams} onChange={(e) => setGrams(e.target.value)} />
        </Field>
        <p className="mt-2 text-3xl font-semibold">{valid ? formatCLP(lineTotal(item.price!, value / 1000)) : " "}</p>
        {error && <p role="alert" className="text-accent-strong">{error}</p>}
        <Button type="submit" variant="primary" className="mt-2 w-full">
          Agregar (Enter)
        </Button>
      </form>
    </Dialog>
  );
}

function PayDialog({
  total,
  onPay,
  onClose,
}: {
  total: number;
  onPay: (method: PaymentMethod, received: number | null) => Promise<void>;
  onClose: () => void;
}) {
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [received, setReceived] = useState("");
  const [busy, setBusy] = useState(false);
  const first = useRef<HTMLDivElement>(null);
  const cash = received.trim() === "" ? total : parseMoney(received);
  const valid = method !== "efectivo" || (cash >= total && cash <= total + 1_000_000);

  useScanGuard(() => {
    setMethod(null);
    setReceived("");
  });
  useEffect(() => {
    if (!method) first.current?.focus();
  }, [method]);

  async function confirm() {
    if (!method || !valid || busy) return;
    setBusy(true);
    await onPay(method, method === "efectivo" ? cash : null);
  }

  return (
    <Dialog title={`Cobrar ${formatCLP(total)}`} onClose={() => (busy ? undefined : method ? setMethod(null) : onClose())}>
      {!method ? (
        <div
          ref={first}
          tabIndex={-1}
          className="grid grid-cols-2 gap-3 outline-none"
          onKeyDown={(e) => {
            const choice = PAYMENT_METHODS[Number(e.key) - 1];
            if (choice) {
              e.preventDefault();
              setMethod(choice.id);
            }
          }}
        >
          {PAYMENT_METHODS.map((m, n) => (
            <Button key={m.id} className="py-6 text-2xl" onClick={() => setMethod(m.id)}>
              {n + 1}. {m.label}
            </Button>
          ))}
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void confirm();
          }}
        >
          {method === "efectivo" ? (
            <>
              <Field label="Paga con (vacío = justo)">
                <TextInput autoFocus inputMode="numeric" value={received} onChange={(e) => setReceived(e.target.value)} />
              </Field>
              <p className="mt-3 text-4xl font-semibold">
                {valid ? `Vuelto ${formatCLP(cash - total)}` : cash < total ? "Falta dinero" : "Revisa el monto"}
              </p>
            </>
          ) : (
            <p className="text-2xl">
              Pago con {PAYMENT_METHODS.find((m) => m.id === method)!.label.toLowerCase()}. Presiona Enter cuando esté aprobado.
            </p>
          )}
          <Button type="submit" variant="primary" autoFocus={method !== "efectivo"} className="mt-4 w-full py-4 text-2xl" disabled={!valid || busy}>
            {busy ? "Guardando…" : "Confirmar (Enter)"}
          </Button>
          <Button className="mt-2 w-full" disabled={busy} onClick={() => setMethod(null)}>
            Cambiar forma de pago
          </Button>
        </form>
      )}
    </Dialog>
  );
}
