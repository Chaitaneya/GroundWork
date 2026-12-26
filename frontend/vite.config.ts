import { cpSync, createReadStream, existsSync } from "node:fs";
import { join } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const PDFJS = join(import.meta.dirname, "node_modules/pdfjs-dist");
const FOLDERS = ["cmaps", "standard_fonts", "wasm", "iccs"];

/** pdf.js loads these at runtime for Asian fonts, fonts a PDF forgot to include
 *  and some image types. Serve them from our own site, not a CDN. */
function pdfjsFiles(): Plugin {
  let ssr = false;
  return {
    name: "pdfjs-files",
    configResolved: (config) => void (ssr = Boolean(config.build.ssr)),
    configureServer(server) {
      server.middlewares.use("/pdfjs", (req, res, next) => {
        const [folder, file] = (req.url ?? "").split("?")[0].slice(1).split("/");
        const path = join(PDFJS, folder ?? "", file ?? "");
        if (!FOLDERS.includes(folder) || !/^[\w.-]+$/.test(file ?? "") || !existsSync(path)) return next();
        if (file.endsWith(".wasm")) res.setHeader("Content-Type", "application/wasm");
        createReadStream(path).pipe(res);
      });
    },
    writeBundle({ dir }) {
      if (!ssr) for (const f of FOLDERS) cpSync(join(PDFJS, f), join(dir!, "pdfjs", f), { recursive: true });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), pdfjsFiles()],
  // SITE_URL, the site's own address, is no secret either. See scripts/site.mjs.
  envPrefix: ["VITE_", "SITE_"],
});
