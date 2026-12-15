import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset URLs so the static build runs from any subpath.
  base: "./",
  build: {
    // LightningCSS (Vite 8 default) rewrites the light-dark() token fallbacks
    // into invalid adjacent var() values; keep the CSS untransformed.
    cssMinify: false,
  },
});
