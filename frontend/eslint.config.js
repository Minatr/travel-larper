// ESLint flat configuration: `npm run lint`, `make lint` and the CI.
import js from '@eslint/js'
import stylistic from '@stylistic/eslint-plugin'
import prettier from 'eslint-config-prettier'
import jsdoc from 'eslint-plugin-jsdoc'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

/** Longest comment line (CLAUDE.md): Prettier wraps the code at this width, never the comments. */
const MAX_COMMENT_LENGTH = 120
/** Code lines are Prettier's: only what it cannot wrap (Tailwind classes, URLs) goes past 120, so no check here. */
const UNCHECKED_CODE_LENGTH = 1000

export default defineConfig([
  globalIgnores(['dist', 'src/models/api.gen.ts']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
      jsdoc.configs['flat/recommended-typescript-error'],
    ],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.browser,
    },
    rules: {
      'jsdoc/require-jsdoc': [
        'error',
        {
          publicOnly: true,
          require: {
            FunctionDeclaration: true,
            ArrowFunctionExpression: true,
            FunctionExpression: true,
          },
          contexts: ['TSTypeAliasDeclaration', 'TSInterfaceDeclaration'],
        },
      ],
      // Types already document parameters and return values; comments explain the why, not the what.
      'jsdoc/require-param': 'off',
      'jsdoc/require-returns': 'off',
    },
  },
  // Turns off the rules that conflict with Prettier, max-len included: set again below, for the comments only.
  prettier,
  // The data scripts (scripts/*.mjs) and this file too: their comments follow the same rule.
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    plugins: { '@stylistic': stylistic },
    rules: {
      '@stylistic/max-len': [
        'error',
        {
          code: UNCHECKED_CODE_LENGTH,
          comments: MAX_COMMENT_LENGTH,
          // A tab counts as 4, as for Go's lll.
          tabWidth: 4,
          ignoreUrls: true,
        },
      ],
    },
  },
])
