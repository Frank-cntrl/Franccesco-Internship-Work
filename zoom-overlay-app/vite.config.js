import { resolve } from "path";
import { defineConfig } from "vite";

function removeCrossOrigin() {
  return {
    name: "remove-crossorigin",
    enforce: "post",
    transformIndexHtml(html) {
      return html.replace(/ crossorigin/g, "");
    },
  };
}

export default defineConfig({
  plugins: [removeCrossOrigin()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        camera: resolve(__dirname, "camera.html"),
      },
    },
  },
  server: {
    port: 3000,
    https: false,
    headers: {
      "Strict-Transport-Security":
        "max-age=63072000; includeSubDomains; preload",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src *; img-src * data: blob:; font-src 'self' data:;",
      "Referrer-Policy": "same-origin",
      "Access-Control-Allow-Origin": "*",
    },
  },
});
