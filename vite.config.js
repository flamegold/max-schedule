import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
    root: "webapp",
    envDir: "..",
    plugins: [react()],
    build: {
        outDir: "../app/dist",
        emptyOutDir: true,
    },
    server: {
        port: 5173,
        strictPort: true,
        proxy: {
            "/api": "http://127.0.0.1:3100",
        },
    },
});
