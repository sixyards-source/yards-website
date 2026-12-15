import { describe, it, expect } from "vitest";
import { parseExport, parseExportFile, captionHints, fixMojibake, IG_FILE_RE } from "../src/instagram.ts";

// "Silk saree — $98 ✨" as Instagram writes it: UTF-8 bytes escaped as \u00XX characters.
const mangled = "Silk saree â\u0080\u0094 $98 â\u009c¨";

describe("instagram export", () => {
  it("decodes Instagram's escaped UTF-8 and leaves normal text alone", () => {
    expect(fixMojibake(mangled)).toBe("Silk saree — $98 ✨");
    expect(fixMojibake("Plain café")).toBe("Plain café"); // é alone is not valid UTF-8 bytes → unchanged
    expect(fixMojibake("Already — fine ✨")).toBe("Already — fine ✨");
  });

  it("matches posts and reels file names only", () => {
    expect(IG_FILE_RE.test("your_instagram_activity/media/posts_1.json")).toBe(true);
    expect(IG_FILE_RE.test("content/reels.json")).toBe(true);
    expect(IG_FILE_RE.test("comments/post_comments_1.json")).toBe(false);
  });

  it("reads single posts, carousels and reels; skips entries without media and unsafe paths", () => {
    const posts = [
      { media: [{ uri: "media/posts/202301/a.jpg", creation_timestamp: 1673000000, title: mangled }] },
      { title: "Carousel", creation_timestamp: 1674000000, media: [{ uri: "media/posts/202301/b1.jpg" }, { uri: "media/posts/202301/b2.heic" }, { uri: "media/posts/x.txt" }] },
      { media: [] },
      { media: [{ uri: "../etc/passwd.jpg", creation_timestamp: 1 }] },
    ];
    const reels = { ig_reels_media: [{ media: [{ uri: "media/reels/202302/r.mp4", creation_timestamp: 1675000000, title: "Reel" }] }] };
    const out = parseExport([{ path: "x/posts_1.json", json: posts }, { path: "x/reels.json", json: reels }, { path: "x/posts_2.json", json: posts }]);
    expect(out.map((p) => p.caption)).toEqual(["Reel", "Carousel", "Silk saree — $98 ✨"]);
    expect(out[0]!.reel).toBe(true);
    expect(out[0]!.media).toEqual([{ uri: "media/reels/202302/r.mp4", kind: "video" }]);
    expect(out[1]!.media.map((m) => m.kind)).toEqual(["image", "image"]);
    expect(out[2]!.takenAt).toBe(new Date(1673000000 * 1000).toISOString());
    expect(new Set(out.map((p) => p.key)).size).toBe(3);
  });

  it("ignores JSON that is not an export", () => {
    expect(parseExportFile("posts_1.json", { hello: "world" })).toEqual([]);
    expect(parseExportFile("posts_1.json", null)).toEqual([]);
  });

  it("suggests title, price, SKU and attributes from a caption", () => {
    const h = captionHints("Silk blend banarasi with nath motifs — $98. In stock in SG. #saree @six.yard.stories\nSY-0042",
      { type: ["Banarasi", "Kanjivaram"], fabric: ["Silk", "Silk blend", "Cotton"], colour: ["Red", "Gold"], occasion: ["Wedding"] });
    expect(h.title).toBe("Silk blend banarasi with nath motifs");
    expect(h.priceCents).toBe(9800);
    expect(h.sku).toBe("SY-0042");
    expect(h.type).toBe("Banarasi");
    expect(h.fabric).toBe("Silk blend");
    expect(h.bodyColour).toBeNull();
    expect(captionHints("S$1,250.00 cotton").priceCents).toBe(125000);
    expect(captionHints("$12,5 typo").priceCents).toBeNull();
    expect(captionHints("SGD 145.50 only").priceCents).toBe(14550);
    expect(captionHints("Price on request").priceCents).toBeNull();
  });
});
