import { build } from "vite";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");

async function buildExtension() {
  if (existsSync(dist)) rmSync(dist, { recursive: true });
  mkdirSync(dist, { recursive: true });

  // Popup (HTML + CSS + JS with possible chunks — served as extension page, OK)
  await build({
    configFile: false,
    root,
    build: {
      outDir: dist,
      emptyOutDir: false,
      minify: false,
      sourcemap: false,
      rollupOptions: {
        input: resolve(root, "src/popup/index.html"),
        output: {
          entryFileNames: "popup.js",
          chunkFileNames: "chunks/[name].js",
          assetFileNames: "[name][extname]",
        },
      },
    },
  });

  // Background as ES module
  await build({
    configFile: false,
    root,
    build: {
      outDir: dist,
      emptyOutDir: false,
      minify: false,
      lib: {
        entry: resolve(root, "src/background/index.ts"),
        formats: ["es"],
        fileName: () => "background.js",
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // Content script as IIFE (self-contained)
  await build({
    configFile: false,
    root,
    build: {
      outDir: dist,
      emptyOutDir: false,
      minify: false,
      lib: {
        entry: resolve(root, "src/content/index.ts"),
        formats: ["iife"],
        name: "HarborContent",
        fileName: () => "content.js",
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
          extend: true,
        },
      },
    },
  });

  // Inpage provider as IIFE
  await build({
    configFile: false,
    root,
    build: {
      outDir: dist,
      emptyOutDir: false,
      minify: false,
      lib: {
        entry: resolve(root, "src/inpage/index.ts"),
        formats: ["iife"],
        name: "HarborInpage",
        fileName: () => "inpage.js",
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
          extend: true,
        },
      },
    },
  });

  copyFileSync(resolve(root, "manifest.json"), resolve(dist, "manifest.json"));
  if (existsSync(resolve(root, "public/icons"))) {
    cpSync(resolve(root, "public/icons"), resolve(dist, "icons"), { recursive: true });
  }

  // Normalize popup HTML location
  const candidates = [
    resolve(dist, "src/popup/index.html"),
    resolve(dist, "popup/index.html"),
    resolve(dist, "index.html"),
  ];
  const popupHtml = candidates.find((p) => existsSync(p));
  if (popupHtml) {
    mkdirSync(resolve(dist, "popup"), { recursive: true });
    let html = readFileSync(popupHtml, "utf8");
    html = html
      .replace(/src="[^"]*popup\.js"/g, 'src="../popup.js"')
      .replace(/href="[^"]*popup\.css"/g, 'href="../popup.css"')
      .replace(/href="[^"]*index\.css"/g, 'href="../index.css"')
      .replace(/href="\/index\.css"/g, 'href="../index.css"')
      .replace(/src="[^"]*\/popup\.js"/g, 'src="../popup.js"')
      .replace(/href="[^"]*\/popup\.css"/g, 'href="../popup.css"');
    writeFileSync(resolve(dist, "popup/index.html"), html);
    if (popupHtml !== resolve(dist, "popup/index.html")) {
      try {
        rmSync(popupHtml);
      } catch {
        /* ignore */
      }
    }
  }

  console.log("Harbor wallet built → dist/");
}

buildExtension().catch((err) => {
  console.error(err);
  process.exit(1);
});
