// Copies PDF.js (pdfjs-dist, legacy build: older Safari too) into public/pdfjs/, so the web app's PDF viewer
// (ui/PdfView.web.tsx) loads it from our own site, only when a PDF is opened: the main bundle never carries it, and no
// third-party CDN is asked. Runs after every npm install / npm ci (package.json "postinstall"); public/pdfjs/ is not
// kept in git. The scripts are written as .js (S3 then serves them as JavaScript, which module scripts require).
const fs = require("fs")
const path = require("path")

const root = path.join(__dirname, "..")
let src
try { src = path.dirname(require.resolve("pdfjs-dist/package.json", { paths: [root] })) } catch { process.exit(0) }
const out = path.join(root, "public", "pdfjs")
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })
fs.copyFileSync(path.join(src, "legacy/build/pdf.min.mjs"), path.join(out, "pdf.min.js"))
fs.copyFileSync(path.join(src, "legacy/build/pdf.worker.min.mjs"), path.join(out, "pdf.worker.min.js"))
for (const dir of ["cmaps", "standard_fonts", "wasm"]) fs.cpSync(path.join(src, dir), path.join(out, dir), { recursive: true })
fs.copyFileSync(path.join(src, "LICENSE"), path.join(out, "LICENSE"))
// the page asks for this one: it loads PDF.js, points it at its worker and hands it over
fs.writeFileSync(path.join(out, "load.js"), `import * as pdfjs from "./pdf.min.js"
pdfjs.GlobalWorkerOptions.workerSrc = new URL("./pdf.worker.min.js", import.meta.url).href
window.__orbitPdfjs = pdfjs
`)
const { version } = require(path.join(src, "package.json"))
fs.writeFileSync(path.join(out, "version.txt"), `pdfjs-dist ${version}\n`)
console.log(`pdfjs-assets: PDF.js ${version} -> public/pdfjs`)
