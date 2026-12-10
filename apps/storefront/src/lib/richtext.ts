/** Plain-text bodies (policies, stories): "## " heading, "- " bullet lines, blank line between paragraphs. Rendered by Astro, never as HTML strings. */
export type Block = { h: string } | { p: string } | { li: string[] };

export function parseBlocks(body: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of body.split(/\n\s*\n/)) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (lines.every((l) => l.startsWith("- "))) blocks.push({ li: lines.map((l) => l.slice(2)) });
    else if (lines[0]?.startsWith("## ")) { blocks.push({ h: lines[0].slice(3) }); if (lines.length > 1) blocks.push({ p: lines.slice(1).join(" ") }); }
    else blocks.push({ p: lines.join(" ") });
  }
  return blocks;
}
