import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      // changeOrigin: false keeps the browser's Host header, which the server's origin check compares against.
      "/api": { target: "http://localhost:3000", changeOrigin: false },
      "/health": { target: "http://localhost:3000", changeOrigin: false },
      "/ws": { target: "ws://localhost:3000", ws: true },
    },
  },
});
