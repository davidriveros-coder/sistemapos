import { useState } from "react";
import { signIn, type User } from "./api";
import { Button, CARD, Field, TextInput } from "./ui";

export function Login({ onEnter, compact }: { onEnter: (user: User) => void; compact?: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className={`mx-auto max-w-md space-y-3 ${compact ? CARD : "p-6"}`}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          onEnter(await signIn(email, password));
        } catch (failure) {
          setError((failure as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 className="font-display text-4xl font-semibold">{compact ? "Inicia sesión de nuevo" : "Porvenir Caja"}</h2>
      {compact && <p>Las ventas pendientes se envían después de entrar.</p>}
      <Field label="Correo">
        <TextInput type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Field label="Contraseña">
        <TextInput type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {error && <p role="alert" className="text-accent-strong">{error}</p>}
      <Button type="submit" variant="primary" className="w-full" disabled={busy}>
        {busy ? "Entrando…" : "Entrar"}
      </Button>
    </form>
  );
}
