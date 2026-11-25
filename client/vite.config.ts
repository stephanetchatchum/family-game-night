import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Read VITE_* variables from the repo-root .env, next to the server's settings.
  envDir: '..',
  server: {
    port: 5173,
    // host: true lets phones on the same Wi-Fi open http://<laptop-ip>:5173 for testing.
    host: true,
  },
  build: {
    target: 'es2020', // old enough for iPhone Safari 14+ and mid-range Android Chrome
    // Warn if any single file gets big: we promised a small download on mobile data.
    chunkSizeWarningLimit: 300,
  },
});
