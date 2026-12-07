// ESLint flat config. Next 16 removed `next lint`, so we call the ESLint CLI directly
// and pull in Next's own rule sets (core web vitals + TypeScript).
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // `any` is allowed only with an explanatory eslint-disable comment (project rule).
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    ignores: [".next/**", "node_modules/**", "public/sw.js", "coverage/**", "playwright-report/**", "test-results/**", "next-env.d.ts", "supabase/types.ts"],
  },
];
export default config;
