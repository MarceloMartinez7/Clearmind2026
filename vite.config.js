
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "ClearMind",
        short_name: "ClearMind",
        description: "Registro emocional diario",
        theme_color: "#794341",
        background_color: "#faf8f5",
        display: "standalone",
        start_url: "/"
      }
    })
  ]
});

