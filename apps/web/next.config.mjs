/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@scantrack/shared'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
