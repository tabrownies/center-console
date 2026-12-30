import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://centerconsole.games",
  output: "static",
  build: {
    format: "directory",
  },
  vite: {
    envDir: "..",
    server: {
      fs: {
        allow: [".."],
      },
    },
  },
});
