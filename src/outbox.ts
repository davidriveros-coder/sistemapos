/**
 * Cola de ventas. Toda venta se guarda en el computador ANTES de enviarla y
 * solo se borra cuando la base responde. El identificador de la venta evita
 * que se registre dos veces.
 */
import type { PendingSale } from "./pos";

export type Deps<R> = {
  read: () => PendingSale[];
  write: (queue: PendingSale[]) => void;
  send: (sale: PendingSale, offline: boolean) => Promise<R>;
};

export type ChargeResult<R> =
  | { status: "sent"; result: R }
  | { status: "queued"; reason: "offline" | "auth" }
  | { status: "rejected"; message: string };

type Failure = { kind?: "offline" | "auth" | "rejected"; message: string };

export function createOutbox<R>({ read, write, send }: Deps<R>) {
  const sending = new Set<string>();
  const remove = (id: string) => write(read().filter((s) => s.id !== id));

  /** Venta nueva: el cliente está al frente. */
  async function charge(sale: PendingSale): Promise<ChargeResult<R>> {
    write([...read(), sale]);
    sending.add(sale.id);
    try {
      const result = await send(sale, false);
      remove(sale.id);
      return { status: "sent", result };
    } catch (error) {
      const failure = error as Failure;
      if (failure.kind === "rejected") {
        remove(sale.id); // no se cobró todavía: se corrige en pantalla
        return { status: "rejected", message: failure.message };
      }
      return { status: "queued", reason: failure.kind === "auth" ? "auth" : "offline" };
    } finally {
      sending.delete(sale.id);
    }
  }

  let running: Promise<void> | null = null;

  async function sendAll() {
    for (const sale of read()) {
      if (sending.has(sale.id)) continue;
      try {
        await send(sale, true);
        remove(sale.id);
      } catch (error) {
        const failure = error as Failure;
        if (failure.kind !== "rejected") throw failure; // se reintenta más tarde
        write(read().map((s) => (s.id === sale.id ? { ...s, error: failure.message } : s)));
      }
    }
  }

  /** Envía lo pendiente. Si ya se está enviando, espera esa misma vuelta. */
  function flush(): Promise<void> {
    running ??= sendAll().finally(() => {
      running = null;
    });
    return running;
  }

  return { charge, flush };
}
