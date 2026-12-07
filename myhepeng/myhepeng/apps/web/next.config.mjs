/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@myhepeng/domain', '@myhepeng/shared', '@myhepeng/api-client'],
};
export default nextConfig;
