import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated or vendored output that is not ours to lint.
    "cloudflare-env.d.ts",
    ".open-next/**",
    ".wrangler/**",
    "drizzle/**",
    // Stray nested build output the OpenNext build leaves behind.
    "prudent-intelligence/**",
  ]),
]);

export default eslintConfig;
