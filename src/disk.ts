/** Lo que se guarda en el computador (en el programa instalado, como archivos). */
declare global {
  interface Window {
    disco?: { leer: (name: string) => string | null; escribir: (name: string, text: string) => boolean };
  }
}

export type DiskName = "catalogo" | "pendientes" | "usuario";

export function readDisk<T>(name: DiskName, fallback: T): T {
  const text = window.disco ? window.disco.leer(name) : localStorage.getItem(`porvenir.${name}`);
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

/** Lanza error si no se pudo guardar: nunca se da por hecha una venta sin guardar. */
export function writeDisk(name: DiskName, value: unknown) {
  const text = JSON.stringify(value);
  if (!window.disco) localStorage.setItem(`porvenir.${name}`, text);
  else if (!window.disco.escribir(name, text)) throw new Error("No se pudo guardar en el computador.");
}
