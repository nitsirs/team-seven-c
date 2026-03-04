/** @type {import('next').NextConfig} */
const nextConfig = {
  // PeerJS uses browser globals — suppress SSR warnings
  webpack: (config) => {
    config.resolve.fallback = { ...config.resolve.fallback, net: false, tls: false };
    return config;
  },
};

export default nextConfig;
