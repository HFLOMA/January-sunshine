import { defineConfig } from "vite";

// ตอนพัฒนา: หน้าเว็บจาก Vite (5173) ส่ง /ws ต่อไปที่เซิร์ฟเวอร์เกม (8787)
export default defineConfig({
  server: {
    proxy: {
      "/ws": { target: "ws://localhost:8787", ws: true },
    },
  },
});
