/** Piezas comunes: botones grandes, campos, ventanas y protección del lector. */
import { useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { formatCLP, formatKg } from "./format";
import { itemKey, itemName, type Item } from "./pos";

export const INPUT = "mt-1 w-full rounded-xl border-2 border-line bg-surface px-4 py-3 text-xl";
export const CARD = "rounded-2xl border border-line bg-surface p-4";

const VARIANTS = {
  primary: "border-accent-strong bg-accent-strong text-white",
  normal: "border-line bg-surface",
  selected: "border-accent bg-accent-soft font-semibold",
};

export function Button({
  variant = "normal",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS }) {
  return (
    <button
      type="button"
      {...props}
      className={`min-h-12 rounded-xl border-2 px-4 py-2 text-lg font-medium disabled:opacity-40 ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-base font-medium">
      {label}
      {children}
    </label>
  );
}

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input autoComplete="off" spellCheck={false} {...props} className={INPUT} />;
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-10 flex items-center justify-center bg-black/50 p-4"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="max-h-full w-full max-w-lg overflow-auto rounded-2xl bg-background p-6">
        <h2 className="mb-3 font-display text-3xl font-semibold">{title}</h2>
        {children}
        <p className="mt-3 text-base text-muted">Esc: cerrar</p>
      </div>
    </div>
  );
}

/**
 * El lector "escribe" muy rápido y presiona Enter. En una ventana eso podría
 * confirmar un pago por accidente: esto detecta que lo escrito vino del lector.
 */
export function useScanGuard(onScan: () => void) {
  const keys = useRef<number[]>([]);
  const callback = useRef(onScan);
  callback.current = onScan;
  useEffect(() => {
    function watch(event: KeyboardEvent) {
      const now = event.timeStamp;
      const times = keys.current;
      if (times.length && now - times[times.length - 1] > 50) times.length = 0;
      if (event.key === "Enter") {
        if (times.length >= 4) {
          event.preventDefault();
          event.stopPropagation();
          callback.current();
        }
        times.length = 0;
      } else if (event.key.length === 1) {
        times.push(now);
      }
    }
    window.addEventListener("keydown", watch, true);
    return () => window.removeEventListener("keydown", watch, true);
  }, []);
}

export function stockText(i: Item): string {
  return i.by_weight ? formatKg(i.stock) : `${i.stock} un.`;
}

/** Resultados de búsqueda: se eligen con las flechas y Enter. */
export function ResultList({ items, selected, onPick }: { items: Item[]; selected: number; onPick: (i: Item) => void }) {
  return (
    <ul className="mt-2 space-y-1">
      {items.map((i, n) => (
        <li key={itemKey(i)}>
          <Button
            tabIndex={-1}
            variant={n === selected ? "selected" : "normal"}
            className="flex w-full justify-between gap-3 text-left"
            onClick={() => onPick(i)}
          >
            <span>{itemName(i)}</span>
            <span className="whitespace-nowrap">
              {i.price === null ? "sin precio" : `${formatCLP(i.price)}${i.by_weight ? "/kg" : ""}`} · {stockText(i)}
            </span>
          </Button>
        </li>
      ))}
    </ul>
  );
}
