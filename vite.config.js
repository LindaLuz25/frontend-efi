import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Puerto fijo (no el 5173 del frontend de pacientes): el backend solo
  // permite CORS desde localhost:5173 y localhost:5174 (SecurityConfig).
  server: {
    port: 5174,
    strictPort: true,
  },
})
