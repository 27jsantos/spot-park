// Builds the owner demo into one file, dist/demo.html. "npm run build" runs this after the website itself.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const oneFile = {
  name: "one-file", enforce: "post",
  generateBundle(_, files) {
    const page = files["demo.html"];
    for (const [name, f] of Object.entries(files)) {
      if (name.endsWith(".css")) page.source = page.source.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${f.source}</style>`);
      else if (name.endsWith(".js")) {
        page.source = page.source.replace(/<script type="module"[^>]*><\/script>/, "");
        page.source = page.source.replace("</body>", () => `<script type="module">${f.code.replace(/<\/script/g, "<\\/script")}</script></body>`);
      } else continue;
      delete files[name];
    }
  },
};
export default defineConfig({
  root: "demo",
  base: "./",
  plugins: [react(), oneFile],
  resolve: { alias: [{ find: /^\.\/supabaseClient$/, replacement: fileURLToPath(new URL("./demo/client.js", import.meta.url)) }] },
  build: { outDir: "../dist", emptyOutDir: false, copyPublicDir: false, rolldownOptions: { input: "demo/demo.html" }, assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false },
});
