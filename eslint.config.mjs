import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", ".open-next/**", ".wrangler/**", "freebuff-sites-build/**", "freebuff.open-next.config.ts", "freebuff.wrangler.jsonc", ".freebuff/**", "data/**", "backups/**", "next-env.d.ts", "scripts/**"]),
]);

export default eslintConfig;
