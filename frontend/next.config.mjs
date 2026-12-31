/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export", // static site: deploys to Vercel, Cloudflare Pages or any static host
  trailingSlash: true,
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
};
export default nextConfig;
