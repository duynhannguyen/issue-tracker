/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: true,
  // Next would otherwise write AGENTS.md into the repo on every `next dev`.
  agentRules: false,
  experimental: { agentUpgrade: false },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
    ],
  },
};
