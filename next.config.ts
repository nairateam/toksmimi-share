import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The service worker must never be cached stale, or a fixed share handler wouldn't reach phones.
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] }];
  },
};

export default nextConfig;
