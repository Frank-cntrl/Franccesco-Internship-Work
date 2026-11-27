import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: [
      "localhost",
      "appssdk.zoom.us",
      "0276-2400-1a00-b080-5688-5530-3bfd-a97b-c4e7.ngrok-free.app",
    ],
    headers: {
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self' 'unsafe-inline' https://appssdk.zoom.us; style-src 'self' 'unsafe-inline';",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    },
  },
});
