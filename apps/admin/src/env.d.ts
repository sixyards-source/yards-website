/// <reference path="../.astro/types.d.ts" />
declare module "cloudflare:workers" {
  import type { Db } from "@sy/db";
  interface R2Like {
    put(key: string, value: ArrayBuffer | Uint8Array, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
    get(key: string): Promise<{ body: ReadableStream; httpEtag: string; httpMetadata?: { contentType?: string } } | null>;
    delete(key: string): Promise<void>;
  }
  export const env: {
    readonly ENVIRONMENT: string;
    readonly ACCESS_TEAM_DOMAIN: string;
    readonly ACCESS_AUD: string;
    readonly PHONE_HASH_KEY?: string;
    readonly DB: Db;
    readonly PHOTOS: R2Like;
    readonly PRIVATE_FILES: R2Like;
  };
}

declare namespace App {
  interface Locals {
    staff: { id: string; email: string; role: import("@sy/shared").Role; totpSecret: string | null };
    steppedUp: boolean;
    sessionToken: string;
  }
}
