import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { existsSync } from "node:fs";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./", // la app carga los archivos desde el disco
  // Usa el mismo .env.local de la web. Solo entran las variables NEXT_PUBLIC_
  // (la clave secreta nunca queda dentro del programa).
  // En el repositorio del instalador no hay web: se usa .env.production de aquí.
  envDir: existsSync("../.env.local") ? ".." : ".",
  envPrefix: "NEXT_PUBLIC_",
  plugins: [react(), tailwindcss()],
});
