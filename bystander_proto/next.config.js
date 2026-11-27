/** @type {import('next').NextConfig} */
const nextConfig = {
  // output: "export" removed to support dynamic routes (e.g. /view/[token]).
  // The secure viewer page (/view/[token]) is a web-only page and does not
  // need to be included in the Capacitor static export.
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
};

module.exports = nextConfig;
