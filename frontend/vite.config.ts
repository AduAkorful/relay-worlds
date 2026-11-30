import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// The fonts the first screen sets its title and body in. Preloading them lets them download beside the script
// instead of after the stylesheet is read.
const firstFonts = [/im-fell-english-latin-400-normal-[^/]+\.woff2$/, /instrument-sans-latin-400-normal-[^/]+\.woff2$/];

function earlyHints(rpcUrl: string | undefined): Plugin {
  return {
    name: "relay-worlds-early-hints",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx) {
        const tags = [];
        try {
          if (rpcUrl) tags.push({ tag: "link", attrs: { rel: "preconnect", href: new URL(rpcUrl).origin, crossorigin: "" }, injectTo: "head" as const });
        } catch { /* a bad URL is reported by the app's own config check */ }
        for (const name of Object.keys(ctx.bundle ?? {})) {
          if (firstFonts.some((font) => font.test(name))) {
            tags.push({ tag: "link", attrs: { rel: "preload", href: `/${name}`, as: "font", type: "font/woff2", crossorigin: "" }, injectTo: "head" as const });
          }
        }
        return tags;
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    plugins: [react(), earlyHints(env.VITE_RPC_URL)],
    server: { host: "127.0.0.1" },
  };
});
