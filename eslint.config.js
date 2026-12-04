import js from "@eslint/js";
import tseslint from "typescript-eslint";
import security from "eslint-plugin-security";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/.astro/**", "**/.wrangler/**", "public/**", "worker/**", "**/worker-configuration.d.ts", "brand/**"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  security.configs.recommended,
  {
    rules: {
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-restricted-properties": [
        "error",
        { property: "innerHTML", message: "Never write HTML from strings. Use the framework's escaping." },
        { property: "outerHTML", message: "Never write HTML from strings." },
        { property: "insertAdjacentHTML", message: "Never write HTML from strings." },
      ],
      "no-restricted-syntax": [
        "error",
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: "Banned (S8)." },
        {
          selector: "CallExpression[callee.property.name='prepare'] > TemplateLiteral[expressions.length>0]",
          message: "SQL must use bound parameters, never interpolation (S7).",
        },
        {
          selector: "CallExpression[callee.property.name='exec'] > TemplateLiteral[expressions.length>0]",
          message: "SQL must use bound parameters, never interpolation (S7).",
        },
      ],
      "security/detect-object-injection": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" }],
    },
  },
  {
    files: ["**/test/**", "**/e2e/**"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off", "security/detect-non-literal-fs-filename": "off" },
  },
);
