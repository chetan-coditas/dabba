import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // create-next-app defaults to Cache Components, which requires every page
  // touching dynamic data (our case for every route — all of them hit the
  // database directly) to be wrapped in Suspense or explicitly cached. This
  // app has no genuinely static pages yet, so that model adds ceremony
  // without benefit right now; revisit once there's a real mix of
  // static/dynamic routes worth optimizing.
  turbopack: {
    // Pin the workspace root to this repo — without this, Turbopack can
    // walk up and pick up an unrelated lockfile from the user's home
    // directory, which is outside our control and unrelated to this project.
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
