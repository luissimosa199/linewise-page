/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      ["/dashboard", "/inbox"],
      ["/scan", "/inbox?upload=true"],
      ["/ticket/:id", "/documents/:id"],
      ["/duplicate-ticket", "/inbox?status=duplicate"],
      ["/parsing-error", "/inbox?status=needs_review"],
      ["/stats", "/analytics"],
      ["/profile", "/settings/account"],
    ].map(([source, destination]) => ({ source, destination, permanent: false }));
  },
  images: {
    minimumCacheTTL: 60,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "media.easy.com.ar",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
};

module.exports = nextConfig;
