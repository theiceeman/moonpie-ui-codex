import path from "node:path";
import type { NextConfig } from "next";

const repositoryRoot = path.resolve(__dirname);

const config: NextConfig = {
  basePath: "",
  distDir: process.env.MOONPIE_BUILD_DIR || ".next",
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  reactCompiler: true,
  turbopack: { root: repositoryRoot },
  outputFileTracingRoot: repositoryRoot,
};
export default config;
