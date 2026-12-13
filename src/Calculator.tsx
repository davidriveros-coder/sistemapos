import { useState } from "react";
import { formatCLP } from "./format";
import { costPerKg, IVA, salePrice } from "./pricing";
import { KG_BUTTONS, parseDecimal } from "./pos";

const FIELDS = [
  { key: "cost", label: "Costo neto del saco ($)" },
  { key: "kg", label: "Kilos del saco" },
  { key: "sackMargin", label: "Margen por saco (%)" },
  { key: "bulkMargin", label: "Margen a granel (%)" },
  { key: "waste", label: "Merma a granel (%)" },
] as const;

type Key = (typeof FIELDS)[number]["key"];

export function Calculator() {
  const [values, setValues] = useState<Record<Key, string>>({
    cost: "",
    kg: "",
    sackMargin: "25",
    bulkMargin: "35",
    waste: "2",
  });
  const [withIva, setWithIva] = useState(true);

  // En el costo los puntos son separadores de miles: "18.000" = 18000.
  const cost = Number(values.cost.replace(/[$.\s]/g, ""));
  const kg = parseDecimal(values.kg);
  const pct = (key: Key) => (values[key].trim() === "" ? NaN : parseDecimal(values[key]) / 100);
  const sackMargin = pct("sackMargin");
  const bulkMargin = pct("bulkMargin");
  const waste = pct("waste");
  const validPct = (n: number) => n >= 0 && n < 1;

  const ready = cost > 0 && kg > 0 && [sackMargin, bulkMargin, waste].every(validPct);
  const iva = withIva ? IVA : 0;
  const perKg = ready ? salePrice(costPerKg(cost, kg, waste), bulkMargin, iva) : 0;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
        {FIELDS.map((f) => (
          <label key={f.key} className="block text-sm font-medium">
            {f.label}
            <input
              inputMode="decimal"
              value={values[f.key]}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-line bg-background px-3 py-2 text-base"
            />
          </label>
        ))}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={withIva} onChange={(e) => setWithIva(e.target.checked)} />
          Sumar IVA (19%)
        </label>
      </div>

      <div className="rounded-2xl border border-line bg-surface p-4" aria-live="polite">
        {ready ? (
          <dl className="space-y-2">
            <Row label="Saco completo" value={salePrice(cost, sackMargin, iva)} />
            <Row label="Precio por kilo" value={perKg} />
            {KG_BUTTONS.map((n) => (
              <Row key={n} label={`${n} kg`} value={perKg * n} />
            ))}
          </dl>
        ) : (
          <p className="text-muted">Escribe el costo y los kilos del saco. Los porcentajes van de 0 a 99.</p>
        )}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex justify-between border-b border-line pb-2">
      <dt>{label}</dt>
      <dd className="font-semibold text-accent-strong">{formatCLP(value)}</dd>
    </div>
  );
}
