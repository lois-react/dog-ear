// Copies files the in-app reader loads at runtime into public/reader/
// (the PDF worker, and Poppins for inside the book's page). Runs before
// dev and build, so they always match the installed packages.
import { copyFileSync, mkdirSync } from "node:fs";

const out = "public/reader";
mkdirSync(out, { recursive: true });
copyFileSync("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", `${out}/pdf.worker.min.mjs`);
for (const w of [400, 600, 700]) {
  copyFileSync(`node_modules/@fontsource/poppins/files/poppins-latin-${w}-normal.woff2`, `${out}/poppins-${w}.woff2`);
}
