/** Passkey sign-up, sign-in and adding a passkey. Talks only to our own /api/auth endpoints. */
import { startRegistration, startAuthentication, browserSupportsWebAuthn } from "@simplewebauthn/browser";

const status = document.querySelector<HTMLElement>("[data-auth-status]");
const say = (text: string) => { if (status) { status.hidden = false; status.textContent = text; } };

async function post(path: string, body?: unknown): Promise<Response> {
  return fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: body === undefined ? "{}" : JSON.stringify(body), credentials: "same-origin" });
}

async function register(adding: boolean): Promise<void> {
  const opts = await (await post("/api/auth/passkey/register/options")).json();
  const response = await startRegistration({ optionsJSON: opts });
  const newsletter = document.querySelector<HTMLInputElement>("[data-newsletter]")?.checked ?? false;
  const res = await post("/api/auth/passkey/register/verify", { response, newsletter });
  if (!res.ok) throw new Error("verify");
  location.href = adding ? "/account?ok=added" : "/account?ok=signed_in";
}

async function login(): Promise<void> {
  const opts = await (await post("/api/auth/passkey/login/options")).json();
  const response = await startAuthentication({ optionsJSON: opts });
  const res = await post("/api/auth/passkey/login/verify", { response });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "verify");
  const next = new URLSearchParams(location.search).get("next");
  location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/account?ok=signed_in";
}

for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-passkey]")) {
  if (!browserSupportsWebAuthn()) { btn.disabled = true; btn.title = "This browser does not support passkeys"; continue; }
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    try {
      const mode = btn.dataset.passkey;
      if (mode === "login") await login();
      else await register(mode === "add");
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      say(name === "NotAllowedError" ? "Cancelled. Try again when you are ready." : e instanceof Error && e.message === "unknown_passkey"
        ? "We do not recognise that passkey. Create an account first." : "That did not work. Please try again.");
    } finally {
      btn.disabled = false;
    }
  });
}
