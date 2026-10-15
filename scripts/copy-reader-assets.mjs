// Copies files the in-app reader loads at runtime into public/reader/: the PDF
// worker, and the book fonts for inside the book's page (with a fonts.css that
// points at them). Runs before dev and build, so they always match the
// installed packages.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const out = "public/reader";
mkdirSync(`${out}/fonts`, { recursive: true });
copyFileSync("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", `${out}/pdf.worker.min.mjs`);

// Book fonts (and handwriting): regular and bold, upright and italic. Latin, plus the extra
// letters used in Yoruba, Igbo, Hausa and other languages (latin-ext, vietnamese).
const FONTS = [
  "poppins",
  "literata",
  "lora",
  "eb-garamond",
  "atkinson-hyperlegible",
  // Handwriting, for notes in the margins.
  "caveat",
  "kalam",
  "patrick-hand",
  "gochi-hand",
  "reenie-beanie",
  "homemade-apple",
];
const SUBSETS = ["latin", "latin-ext", "vietnamese"];
let css = "";
for (const font of FONTS) {
  for (const file of ["400.css", "400-italic.css", "700.css", "700-italic.css"]) {
    const path = `node_modules/@fontsource/${font}/${file}`;
    if (!existsSync(path)) continue;
    for (const block of readFileSync(path, "utf8").split("@font-face").slice(1)) {
      const name = block.match(/files\/([\w-]+)\.woff2/)?.[1];
      if (!name || !SUBSETS.some((s) => name.includes(`-${s}-`))) continue;
      copyFileSync(`node_modules/@fontsource/${font}/files/${name}.woff2`, `${out}/fonts/${name}.woff2`);
      const family = block.match(/font-family:\s*'([^']+)'/)[1];
      const style = block.match(/font-style:\s*(\w+)/)[1];
      const weight = block.match(/font-weight:\s*(\d+)/)[1];
      const range = block.match(/unicode-range:\s*([^;]+);/)?.[1];
      css += `@font-face{font-family:'${family}';font-style:${style};font-weight:${weight};font-display:swap;src:url(/reader/fonts/${name}.woff2) format('woff2')${range ? `;unicode-range:${range}` : ""}}\n`;
    }
  }
}
writeFileSync(`${out}/fonts.css`, css);
