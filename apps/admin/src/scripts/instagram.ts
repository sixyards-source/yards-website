/** Admin > Inventory > Import from Instagram. Reads the owner's unzipped export in the browser and creates review drafts. */
import { toWebp } from "@sy/shared/browser";
import { parseExport, captionHints, IG_FILE_RE, type IgPost, type IgHints } from "@sy/shared/instagram";

const MAX_PHOTOS = 7;
const root = document.querySelector<HTMLElement>("#ig-import");
if (root) init(root);

interface Data { imported: string[]; attrs: Record<"type" | "fabric" | "weave" | "colour" | "occasion", string[]>; freeBytes: number }
interface Row { post: IgPost; hints: IgHints; files: (File | null)[]; box: HTMLInputElement; status: HTMLElement; sold: boolean }

function init(el: HTMLElement) {
  const need = <T extends Element>(sel: string): T => {
    const found = el.querySelector<T>(sel);
    if (!found) throw new Error(`missing ${sel}`);
    return found;
  };
  const data = JSON.parse(el.dataset.ig ?? "{}") as Data;
  const imported = new Set(data.imported);
  const input = need<HTMLInputElement>("#ig-folder");
  const status = need<HTMLElement>("[data-ig-status]");
  const list = need<HTMLElement>("[data-ig-list]");
  const actions = need<HTMLElement>("[data-ig-actions]");
  const note = need<HTMLElement>("[data-ig-note]");
  const go = need<HTMLButtonElement>("[data-ig-go]");
  input.webkitdirectory = true;
  let rows: Row[] = [];
  let urls: string[] = [];

  input.addEventListener("change", async () => {
    for (const u of urls) URL.revokeObjectURL(u);
    urls = [];
    list.replaceChildren();
    rows = [];
    const files = [...(input.files ?? [])];
    const byPath = new Map<string, File>();
    for (const f of files) byPath.set(f.webkitRelativePath.split("/").slice(1).join("/"), f);
    const jsons = [...byPath].filter(([p]) => IG_FILE_RE.test(p));
    if (jsons.length === 0) {
      status.textContent = "No posts or reels found. Pick the unzipped export folder (it contains posts_1.json or reels.json), and make sure you chose JSON format.";
      return;
    }
    status.textContent = "Reading the export…";
    const parsed: { path: string; json: unknown }[] = [];
    for (const [path, f] of jsons) {
      try { parsed.push({ path, json: JSON.parse(await f.text()) }); } catch { /* not JSON: skip */ }
    }
    const posts = parseExport(parsed);
    const paths = [...byPath.keys()];
    const resolve = (uri: string) => byPath.get(uri) ?? byPath.get(paths.find((p) => p.endsWith(`/${uri}`)) ?? "") ?? null;
    for (const post of posts) {
      const done = imported.has(post.key);
      const files = post.media.slice(0, MAX_PHOTOS).map((m) => resolve(m.uri));
      const hints = captionHints(post.caption, data.attrs);
      rows.push(render(post, hints, files, done));
    }
    const fresh = rows.filter((r) => !r.box.disabled).length;
    status.textContent = `${posts.length} posts found: ${fresh} new, ${posts.length - fresh} already imported.`;
    actions.hidden = fresh === 0;
    note.hidden = fresh === 0;
  });

  function render(post: IgPost, hints: IgHints, files: (File | null)[], done: boolean): Row {
    const li = document.createElement("li");
    li.className = "ig-row";
    const label = document.createElement("label");
    label.className = "check";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.disabled = done;
    const first = files.find((f, i) => f && post.media[i]?.kind === "image");
    if (first) {
      const img = document.createElement("img");
      const u = URL.createObjectURL(first);
      urls.push(u);
      img.src = u;
      img.alt = "";
      img.width = 64;
      img.height = 80;
      img.loading = "lazy";
      label.append(box, img);
    } else if (post.reel && files[0]) {
      // Reels: a muted, still preview (first frame) so repeated reels with the same caption can be told apart.
      const vid = document.createElement("video");
      const u = URL.createObjectURL(files[0]);
      urls.push(u);
      vid.src = u;
      vid.muted = true;
      vid.preload = "metadata";
      vid.playsInline = true;
      vid.setAttribute("aria-hidden", "true");
      vid.addEventListener("mouseenter", () => { void vid.play().catch(() => undefined); });
      vid.addEventListener("mouseleave", () => vid.pause());
      label.append(box, vid);
    } else label.append(box);
    const text = document.createElement("span");
    const day = post.takenAt ? post.takenAt.slice(0, 10).split("-").reverse().join("-") : "no date";
    const missing = files.filter((f) => !f).length;
    const sold = /\bsold\b/i.test(post.caption);
    const bits = [sold ? "SOLD" : "", day, post.reel ? "Reel" : `${files.length} photo${files.length === 1 ? "" : "s"}`,
      hints.priceCents ? `S$${(hints.priceCents / 100).toFixed(2)}` : "no price", hints.type ?? "", hints.fabric ?? "",
      missing ? `${missing} file${missing === 1 ? "" : "s"} missing` : "", done ? "already imported" : ""].filter(Boolean);
    const strong = document.createElement("strong");
    strong.textContent = hints.title || "(no caption)";
    const meta = document.createElement("span");
    meta.className = "small muted";
    meta.textContent = ` · ${bits.join(" · ")}`;
    text.append(strong, meta);
    label.append(text);
    const st = document.createElement("span");
    st.className = "small";
    st.setAttribute("role", "status");
    li.append(label, st);
    list.append(li);
    return { post, hints, files, box, status: st, sold };
  }

  // "Select all" leaves out posts whose caption says SOLD; tick those by hand if you want a sold archive.
  need("[data-ig-all]").addEventListener("click", () => { for (const r of rows) if (!r.box.disabled && !r.sold) r.box.checked = true; });
  need("[data-ig-photos]").addEventListener("click", () => { for (const r of rows) if (!r.box.disabled && !r.sold && !r.post.reel) r.box.checked = true; });
  need("[data-ig-none]").addEventListener("click", () => { for (const r of rows) r.box.checked = false; });

  go.addEventListener("click", async () => {
    const picked = rows.filter((r) => r.box.checked && !r.box.disabled);
    if (picked.length === 0) { status.textContent = "Select at least one post."; return; }
    go.disabled = true;
    let ok = 0;
    let failed = 0;
    for (const [i, r] of picked.entries()) {
      status.textContent = `Importing ${i + 1} of ${picked.length}…`;
      try {
        const photos = await importOne(r);
        r.box.checked = false;
        r.box.disabled = true;
        imported.add(r.post.key);
        ok++;
        r.status.textContent = photos.failed ? ` Imported with ${photos.done} photos (${photos.failed} could not be read).` : ` Imported with ${photos.done} photos.`;
      } catch {
        failed++;
        r.status.textContent = " Could not import. Try again.";
      }
    }
    status.textContent = `Done: ${ok} imported${failed ? `, ${failed} failed` : ""}. Find them in Inventory under "Needs review".`;
    go.disabled = false;
  });

  async function importOne(r: Row): Promise<{ done: number; failed: number }> {
    const body = new URLSearchParams({
      intent: "create", postKey: r.post.key, takenAt: r.post.takenAt, caption: r.post.caption, title: r.hints.title,
      sku: r.hints.sku ?? "", priceCents: r.hints.priceCents ? String(r.hints.priceCents) : "",
      type: r.hints.type ?? "", fabric: r.hints.fabric ?? "", weave: r.hints.weave ?? "", bodyColour: r.hints.bodyColour ?? "", occasion: r.hints.occasion ?? "",
    });
    const res = await fetch(location.pathname, { method: "POST", body });
    if (!res.ok) throw new Error("create");
    const out = (await res.json()) as { id: string | null; created: boolean };
    if (!out.created || !out.id) return { done: 0, failed: 0 };
    let done = 0;
    let failed = 0;
    for (const [i, file] of r.files.entries()) {
      if (!file) { failed++; continue; }
      let sources: File[];
      try {
        sources = r.post.media[i]?.kind === "video" ? await videoFrames(file) : [file];
      } catch {
        failed++;
        continue;
      }
      for (const source of sources) {
        if (done >= MAX_PHOTOS) break;
        try {
          const webp = await toWebp(source);
          const fd = new FormData();
          fd.set("intent", "photo");
          fd.set("alt", `${r.hints.title || "Saree"} – photo ${done + 1}`.slice(0, 200));
          fd.set("photo", new File([webp], "photo.webp", { type: "image/webp" }));
          const up = await fetch(`/inventory/${encodeURIComponent(out.id)}`, { method: "POST", body: fd });
          if (up.ok && up.url.includes("ok=photo")) done++;
          else failed++;
        } catch {
          failed++;
        }
      }
    }
    return { done, failed };
  }
}

const timeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

/** Three still pictures from a reel, at 20 %, 50 % and 80 % of its length (the opening frame is often a title card). */
const FRAME_AT = [0.2, 0.5, 0.8];
async function videoFrames(file: File): Promise<File[]> {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    await timeout(new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error("video")); }), 20_000);
    const length = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 3;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const ctx = c.getContext("2d");
    if (!ctx || !c.width) throw new Error("frame");
    const out: File[] = [];
    for (const [n, at] of FRAME_AT.entries()) {
      const seeked = new Promise((res) => { v.onseeked = res; });
      v.currentTime = length * at;
      await timeout(seeked, 20_000);
      ctx.drawImage(v, 0, 0);
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
      if (blob) out.push(new File([blob], `frame-${n + 1}.png`, { type: "image/png" }));
    }
    if (!out.length) throw new Error("frame");
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
