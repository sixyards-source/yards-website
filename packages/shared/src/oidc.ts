/** Google ID token checks (OIDC Core 3.1.3.7). The token comes straight from Google's token endpoint over TLS, so no signature check is needed. */
const GOOGLE_ISS = ["https://accounts.google.com", "accounts.google.com"];

export interface IdClaims { iss: string; aud: string; sub: string; exp: number; nonce?: string; email?: string; email_verified?: boolean }

export function checkIdClaims(claims: IdClaims, clientId: string, nonce: string, now = Date.now()): boolean {
  return GOOGLE_ISS.includes(claims.iss) && claims.aud === clientId && claims.exp * 1000 > now && !!nonce && claims.nonce === nonce
    && typeof claims.sub === "string" && claims.sub.length > 0;
}
