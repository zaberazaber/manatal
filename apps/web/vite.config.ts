import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@ats/shared": new URL("../../packages/shared/src/index.ts", import.meta.url)
        .pathname,
    },
  },
  server: {
    port: 3000,
    proxy: {
      // Proxy API calls to the Global API Gateway during development
      "/v1": {
        target: "http://localhost:4000",
        changeOrigin: true,
      },
    },
  },
});
