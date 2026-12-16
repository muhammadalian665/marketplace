// Module boundary rules from IBM-SDD-001 section 2. CI fails on any violation.
import tseslint from "typescript-eslint";

const MODULES = "identity|profiles|media|projects|candidacy|messaging|notifications|discovery|moderation|administration|privacy";

// Rule 2: another module only through its index.ts facade.
const viaFacadeOnly = {
  regex: `(^|/)(${MODULES})/(domain|application|infrastructure|interface)(/|$)`,
  message: "Import another module only through its index.ts facade (SDD 2, rule 2).",
};

// Rule 3: only infrastructure imports Prisma or provider SDKs.
const infraOnly = {
  regex: "^(@prisma/|@ibm/db$|pg$|pg-boss$|@aws-sdk/|postmark$|sharp$|@sentry/)",
  message: "Only the infrastructure layer may import Prisma or provider SDKs (SDD 2, rule 3).",
};

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/.next/**", "**/.turbo/**", "docs/**"] },
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: { parser: tseslint.parser },
    plugins: { "@typescript-eslint": tseslint.plugin },
  },
  // Rule 1: domain imports nothing outside domain and packages/shared.
  {
    files: ["packages/modules/*/domain/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          { regex: "^(?!\\.|@ibm/shared$)", message: "Domain code may import only its own domain and @ibm/shared (SDD 2, rule 1)." },
          { regex: "^\\.\\./(application|infrastructure|interface)(/|$)", message: "Domain must not import outer layers (SDD 2, rule 1)." },
          { regex: "^\\.\\./\\.\\.(/|$)", message: "Domain must not import other modules (SDD 2, rule 1)." },
        ],
      }],
    },
  },
  // Rules 2 and 3 for application and interface layers and facades.
  {
    files: ["packages/modules/*/application/**/*.ts", "packages/modules/*/interface/**/*.ts", "packages/modules/*/index.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [viaFacadeOnly, infraOnly] }] },
  },
  // Rule 2 for infrastructure (which may use Prisma and SDKs).
  {
    files: ["packages/modules/*/infrastructure/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [viaFacadeOnly] }] },
  },
  // Apps use modules only through facades.
  {
    files: ["apps/api/**/*.ts", "apps/worker/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [viaFacadeOnly] }] },
  },
  // Rule 4: the web app talks to the API over HTTP only.
  {
    files: ["apps/web/**/*.ts", "apps/web/**/*.tsx"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{ regex: "^@ibm/(modules|db|platform)(/|$)", message: "apps/web uses the generated API client, never server packages (SDD 2, rule 4)." }],
      }],
    },
  },
);
