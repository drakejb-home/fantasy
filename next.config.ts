import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "763445962456-brand-assets.s3.us-west-2.amazonaws.com",
        pathname: "/brandwebsite/s3fs-public/Yahoo_Fantasy.svg",
      },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
