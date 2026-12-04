// Types for page code (DOM). Worker code is checked separately with the full Workers runtime types.
declare module "cloudflare:workers" {
  import type { Db } from "@sy/db";
  export const env: {
    readonly LAUNCHED: string;
    readonly ENVIRONMENT: string;
    readonly DB: Db;
    readonly PAYNOW_ENABLED?: string;
    readonly PAYNOW_PROXY?: string;
    readonly GOOGLE_CLIENT_ID?: string;
    readonly GOOGLE_CLIENT_SECRET?: string;
    readonly PHONE_HASH_KEY?: string;
  };
}

declare namespace App {
  interface Locals {
    customer: import("@sy/db").Customer | null;
  }
}
