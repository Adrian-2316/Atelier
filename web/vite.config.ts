import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The build goes into Spring Boot's static folder. In dev, API, login and logout calls go to Spring on :8080.
export default defineConfig({
  plugins: [react()],
  build: { outDir: "../src/main/resources/static", emptyOutDir: true },
  server: {
    proxy: {
      "/api": "http://localhost:8080",
      "/oauth2": "http://localhost:8080",
      "/login": "http://localhost:8080",
      "/logout": "http://localhost:8080",
    },
  },
});
