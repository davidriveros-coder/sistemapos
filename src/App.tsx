import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, loadCatalog, savedUser, sendSale, signOut, type User } from "./api";
import { Calculator } from "./Calculator";
import { readDisk, writeDisk } from "./disk";
import { formatCLP } from "./format";
import { Login } from "./Login";
import { createOutbox } from "./outbox";
import { applyPending, type Item, type PendingSale } from "./pos";
import { ProductsScreen } from "./ProductsScreen";
import { ReportsScreen } from "./ReportsScreen";
import { SellScreen, type ChargeOutcome } from "./SellScreen";
import { Button } from "./ui";

const TABS = ["Vender", "Productos", "Reportes", "Calculadora"] as const;
type Tab = (typeof TABS)[number];

export function App() {
  const [user, setUser] = useState<User | null>(savedUser);
  const [needLogin, setNeedLogin] = useState(false);
  const [tab, setTab] = useState<Tab>("Vender");
  const [catalog, setCatalog] = useState<Item[]>(() => readDisk("catalogo", []));
  const [pending, setPending] = useState<PendingSale[]>(() => readDisk("pendientes", []));
  const [online, setOnline] = useState(true);
  const [problem, setProblem] = useState("");
  const syncing = useRef(false);

  const outbox = useMemo(
    () =>
      createOutbox({
        read: () => readDisk<PendingSale[]>("pendientes", []),
        write: (queue) => {
          writeDisk("pendientes", queue);
          setPending(queue);
        },
        send: sendSale,
      }),
    [],
  );

  const handle = useCallback((error: unknown) => {
    const kind = error instanceof ApiError ? error.kind : "offline";
    if (kind === "offline") setOnline(false);
    if (kind === "auth") setNeedLogin(true);
    setProblem(error instanceof ApiError && error.message !== "Sin conexión." ? error.message : "");
  }, []);

  const reload = useCallback(async () => {
    try {
      const items = await loadCatalog();
      writeDisk("catalogo", items);
      setCatalog(items);
      setOnline(true);
      setProblem("");
    } catch (error) {
      handle(error);
    }
  }, [handle]);

  /** Envía las ventas pendientes y actualiza productos. */
  const sync = useCallback(async () => {
    if (syncing.current) return;
    syncing.current = true;
    try {
      await outbox.flush();
      await reload();
    } catch (error) {
      handle(error);
    } finally {
      syncing.current = false;
    }
  }, [outbox, reload, handle]);

  const ready = Boolean(user) && !needLogin;

  useEffect(() => {
    if (!ready) return;
    void sync();
    const timer = setInterval(() => void sync(), 30_000);
    const offline = () => setOnline(false);
    window.addEventListener("online", sync);
    window.addEventListener("offline", offline);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", offline);
    };
  }, [ready, sync]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      const next = TABS[["F1", "F2", "F3", "F4"].indexOf(event.key)];
      // Con una ventana abierta (cobro, gramos) no se cambia de pantalla.
      if (!next || document.querySelector("[role=dialog]")) return;
      event.preventDefault();
      setTab(next);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  const items = useMemo(() => applyPending(catalog, pending), [catalog, pending]);

  async function charge(sale: PendingSale): Promise<ChargeOutcome> {
    let result;
    try {
      result = await outbox.charge(sale);
    } catch (error) {
      return { ok: false, message: `${(error as Error).message} La venta NO quedó registrada.` };
    }
    if (result.status === "rejected") {
      void reload();
      return { ok: false, message: result.message };
    }
    if (result.status === "queued") {
      if (result.reason === "offline") setOnline(false);
      else setNeedLogin(true);
      return { ok: true, message: `Venta guardada en el computador: ${formatCLP(sale.total)}` };
    }
    setOnline(true);
    void reload();
    return { ok: true, message: `Venta N° ${result.result.order_number}: ${formatCLP(result.result.total)}` };
  }

  if (!user) {
    return (
      <Login
        onEnter={(u) => {
          setUser(u);
          setNeedLogin(false);
        }}
      />
    );
  }

  const failed = pending.filter((s) => s.error);

  return (
    <div className="mx-auto max-w-7xl p-4">
      <header className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto font-display text-3xl font-semibold">Porvenir Caja</h1>
        {TABS.map((t, n) => (
          <Button key={t} variant={tab === t ? "selected" : "normal"} onClick={() => setTab(t)}>
            {t} (F{n + 1})
          </Button>
        ))}
        <Button onClick={() => void sync()}>Actualizar</Button>
        <Button
          onClick={async () => {
            if (!online && !confirm("Sin internet no podrás volver a entrar. ¿Salir igual?")) return;
            await signOut();
            setUser(null);
          }}
        >
          Salir
        </Button>
      </header>

      <p role="status" className={`mb-3 rounded-xl px-4 py-2 text-lg font-semibold ${online && !pending.length ? "bg-success-soft" : "bg-accent-soft"}`}>
        {online ? "● Con conexión" : "○ Sin conexión: puedes seguir vendiendo"}
        {" · "}
        {pending.length === 1 ? "1 venta pendiente de enviar" : `${pending.length} ventas pendientes de enviar`}
      </p>
      {problem && <p role="alert" className="mb-3 text-lg text-accent-strong">{problem}</p>}
      {failed.length > 0 && (
        <div role="alert" className="mb-3 rounded-xl border-2 border-accent-strong p-3 text-lg">
          {failed.map((s) => (
            <p key={s.id}>
              No se pudo enviar la venta de {formatCLP(s.total)} del {new Date(s.soldAt).toLocaleString("es-CL")}: {s.error}
            </p>
          ))}
          <p className="text-base">Sigue guardada en el computador. Se volverá a intentar.</p>
        </div>
      )}

      {needLogin && (
        <div className="mb-4">
          <Login
            compact
            onEnter={(u) => {
              setUser(u);
              setNeedLogin(false);
            }}
          />
        </div>
      )}

      {/* Vender queda montada para no perder la venta al cambiar de pantalla. */}
      <div hidden={tab !== "Vender"}>
        <SellScreen active={tab === "Vender" && !needLogin} items={items} onCharge={charge} />
      </div>
      <div hidden={tab !== "Productos"}>
        <ProductsScreen active={tab === "Productos"} online={online} items={items} reload={reload} />
      </div>
      {tab === "Reportes" && <ReportsScreen online={online} items={items} reload={reload} />}
      {tab === "Calculadora" && <Calculator />}
    </div>
  );
}
