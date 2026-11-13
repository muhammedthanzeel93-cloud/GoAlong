/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@keram/constants', '@keram/shared-types', '@keram/api-client'],
};

export default nextConfig;
