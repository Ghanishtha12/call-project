/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {
    // Ensure Turbopack uses this project root (avoids picking parent folders)
    root: './',
  },
};

export default nextConfig;
