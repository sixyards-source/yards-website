// Types for page code (DOM). Worker code is checked separately with the full Workers runtime types.
declare module "cloudflare:workers" {
  export const env: { readonly LAUNCHED: string; readonly ENVIRONMENT: string };
}
