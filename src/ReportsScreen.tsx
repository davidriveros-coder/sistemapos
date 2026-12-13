import { useCallback, useEffect, useState } from "react";
import { loadReport, voidSale, type Report } from "./api";
import { formatCLP, formatKg } from "./format";
import { PAYMENT_METHODS, itemKey, itemName, minStock, type Item } from "./pos";
import { Button, CARD, Dialog, Field, TextInput, stockText, useScanGuard } from "./ui";

const today = () => new Date().toLocaleDateString("sv-SE"); // AAAA-MM-DD local

const sales = (n: number) => (n === 1 ? "1 venta" : `${n} ventas`);

type Sale = Report["sales"][number];

export function ReportsScreen({ online, items, reload }: { online: boolean; items: Item[]; reload: () => Promise<void> }) {
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [voiding, setVoiding] = useState<Sale | null>(null);

  const refresh = useCallback(async () => {
    try {
      setReport(await loadReport(from, to));
      setError("");
    } catch (e) {
      setReport(null);
      setError((e as Error).message);
    }
  }, [from, to]);

  useEffect(() => {
    if (online && from && to) void refresh();
  }, [online, from, to, refresh]);

  const low = items.filter((i) => i.active && i.price !== null && i.stock <= minStock(i)).sort((a, b) => a.stock - b.stock);
  const total = report ? Object.values(report.methods).reduce((n, m) => n + m.total, 0) : 0;
  const count = report ? Object.values(report.methods).reduce((n, m) => n + m.count, 0) : 0;

  return (
    <div className="space-y-4">
      {!online && <p className={`${CARD} text-2xl`}>Los reportes necesitan internet.</p>}
      {online && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Desde">
              <TextInput type="date" autoFocus value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="Hasta">
              <TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
            <Button
              onClick={() => {
                setFrom(today());
                setTo(today());
              }}
            >
              Hoy
            </Button>
            <Button onClick={() => void refresh()}>Actualizar</Button>
          </div>
          {error && <p role="alert" className="text-xl text-accent-strong">{error}</p>}
        </>
      )}

      {online && report && (
        <>
          <section className={CARD}>
            <h2 className="font-display text-3xl font-semibold">Cierre de caja</h2>
            <table className="mt-2 w-full max-w-xl text-left text-xl">
              <tbody>
                {PAYMENT_METHODS.map((m) => (
                  <tr key={m.id} className="border-b border-line">
                    <td className="py-2">{m.label}</td>
                    <td>{sales(report.methods[m.id]?.count ?? 0)}</td>
                    <td className="text-right font-semibold">{formatCLP(report.methods[m.id]?.total ?? 0)}</td>
                  </tr>
                ))}
                <tr className="text-2xl font-semibold">
                  <td className="py-2">Total</td>
                  <td>{sales(count)}</td>
                  <td className="text-right">{formatCLP(total)}</td>
                </tr>
              </tbody>
            </table>
            <p className="mt-3 text-xl">
              Ganancia (sin IVA): <strong>{formatCLP(report.profit)}</strong>
            </p>
            {report.without_cost > 0 && (
              <p className="text-muted">No incluye {formatCLP(report.without_cost)} vendidos en productos sin costo anotado.</p>
            )}
            {report.web_total > 0 && <p className="text-muted">Aparte, en la tienda web: {formatCLP(report.web_total)}.</p>}
          </section>

          <section className={CARD}>
            <h2 className="font-display text-3xl font-semibold">Ventas</h2>
            {report.sales.length === 0 && <p className="text-muted">No hay ventas en estas fechas.</p>}
            <ul className="divide-y divide-line">
              {report.sales.map((s) => (
                <li key={s.id} className="flex flex-wrap items-start gap-3 py-3">
                  <div className={`min-w-64 flex-1 ${s.status === "anulado" ? "text-muted line-through" : ""}`}>
                    <p className="text-xl font-semibold">
                      N° {s.order_number} · {formatCLP(s.total)} · {PAYMENT_METHODS.find((m) => m.id === s.method)?.label}
                    </p>
                    <p className="text-base text-muted">
                      {new Date(s.paid_at).toLocaleString("es-CL")} · {s.seller ?? "—"}
                      {s.offline && " · hecha sin internet"}
                    </p>
                    <p className="text-base">
                      {s.items
                        ?.map((i) => `${i.mode === "granel" ? formatKg(Number(i.quantity)) : Number(i.quantity)} ${i.name}`)
                        .join(" · ")}
                    </p>
                    {s.review_note && <p className="text-base text-accent-strong">Revisar: {s.review_note}</p>}
                  </div>
                  {s.status === "anulado" ? (
                    <p className="text-base text-accent-strong">Anulada: {s.void_reason}</p>
                  ) : (
                    <Button onClick={() => setVoiding(s)}>Anular</Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <section className={CARD}>
        <h2 className="font-display text-3xl font-semibold">Poco stock ({low.length})</h2>
        <ul className="max-h-96 divide-y divide-line overflow-auto text-lg" tabIndex={0}>
          {low.map((i) => (
            <li key={itemKey(i)} className="flex justify-between gap-3 py-1">
              <span>{itemName(i)}</span>
              <span className={`font-semibold ${i.stock < 0 ? "text-accent-strong" : ""}`}>{stockText(i)}</span>
            </li>
          ))}
        </ul>
      </section>

      {voiding && (
        <VoidDialog
          sale={voiding}
          onClose={() => setVoiding(null)}
          onDone={async () => {
            setVoiding(null);
            await Promise.all([refresh(), reload()]);
          }}
        />
      )}
    </div>
  );
}

function VoidDialog({ sale, onClose, onDone }: { sale: Sale; onClose: () => void; onDone: () => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useScanGuard(() => setReason(""));
  return (
    <Dialog title={`Anular venta N° ${sale.order_number}`} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          try {
            await voidSale(sale.id, reason);
            await onDone();
          } catch (failure) {
            setError((failure as Error).message);
            setBusy(false);
          }
        }}
      >
        <p className="text-xl">
          Se devuelve el stock. Total: <strong>{formatCLP(sale.total)}</strong>
        </p>
        <Field label="Motivo">
          <TextInput autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-accent-strong">{error}</p>}
        <Button type="submit" variant="primary" className="mt-3 w-full" disabled={busy || reason.trim().length < 3}>
          Anular venta (Enter)
        </Button>
      </form>
    </Dialog>
  );
}
