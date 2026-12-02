import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // 本文・トークン等をログに出さないため console の直接使用を禁止（Phase 3 で許可リストロガーを用意）
      "no-console": "error",
      // XSS 対策
      "react/no-danger": "error",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    // Google Apps Script テンプレート（Next.js アプリとは別物。node gas/hina-beauty-sns/test/run-tests.js で検証）
    "gas/**",
  ]),
]);

export default eslintConfig;
