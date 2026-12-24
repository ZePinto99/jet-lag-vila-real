import type { Config } from 'tailwindcss'
import colors from 'tailwindcss/colors'

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: colors.neutral[950],
        foreground: colors.white,
        team: { west: colors.blue[500], east: colors.pink[500] },
        focus: colors.amber[300],
      },
    },
  },
  plugins: [],
}

export default config
