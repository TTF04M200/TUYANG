import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/webview/index.html', './src/webview/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Segoe UI"', '"PingFang SC"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
        display: ['"Saira"', '"Segoe UI"', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Mono"', 'Consolas', 'monospace'],
      },
      colors: {
        surface: {
          0: 'var(--ty-bg-0)',
          1: 'var(--ty-bg-1)',
          2: 'var(--ty-bg-2)',
          3: 'var(--ty-bg-3)',
        },
        ink: {
          primary: 'var(--ty-text-primary)',
          secondary: 'var(--ty-text-secondary)',
          muted: 'var(--ty-text-muted)',
        },
        line: {
          subtle: 'var(--ty-border-subtle)',
          strong: 'var(--ty-border-strong)',
        },
        accent: {
          DEFAULT: 'var(--ty-accent)',
          dim: 'var(--ty-accent-dim)',
        },
      },
    },
  },
  plugins: [],
};

export default config;
