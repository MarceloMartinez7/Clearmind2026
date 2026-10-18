
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,ttf}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/google-calendar-callback\.html$/],
        cleanupOutdatedCaches: true
      },
      includeAssets: ["pwa/apple-touch-icon.png"],
      manifest: {
        id: "/",
        name: "ClearMind",
        short_name: "ClearMind",
        description: "Registro emocional diario",
        theme_color: "#794341",
        background_color: "#faf8f5",
        display: "standalone",
        start_url: "/",
        scope: "/",
        lang: "es",
        icons: [
          { src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "/pwa/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
        ]
      }
    })
  ]
});

