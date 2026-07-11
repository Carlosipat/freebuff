/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        bg: {
          DEFAULT: 'var(--bg)',
          2: 'var(--bg2)',
          3: 'var(--bg3)',
          4: 'var(--bg4)',
          5: 'var(--bg5)',
        },
        text: {
          DEFAULT: 'var(--text)',
          2: 'var(--text2)',
          3: 'var(--text3)',
        },
        accent: {
          DEFAULT: 'var(--accent)',
          2: 'var(--accent2)',
          bg: 'var(--accent-bg)',
          'bg-2': 'var(--accent-bg2)',
        },
        success: {
          DEFAULT: 'var(--success)',
        },
        danger: {
          DEFAULT: 'var(--danger)',
        },
        info: {
          DEFAULT: 'var(--info)',
        },
        border: {
          DEFAULT: 'var(--border)',
          2: 'var(--border2)',
        },
      },
      fontFamily: {
        ui: ["-apple-system", "BlinkMacSystemFont", "'Segoe UI'", "sans-serif"],
        mono: ["'SF Mono'", "'Cascadia Code'", "monospace"],
      },
      borderRadius: {
        DEFAULT: '8px',
        2: '12px',
      },
      spacing: {
        sidebar: '260px',
      },
      maxWidth: {
        'msg-user': '72%',
      },
      animation: {
        'blink': 'blink 1.2s infinite',
        'slide-in': 'slideIn 0.22s ease',
        'pulse-badge': 'pulse-badge 1.5s ease-in-out infinite',
        'shimmer': 'shimmer 1.5s ease-in-out infinite',
        'spin-slow': 'spin 3s linear infinite',
        'glow-pulse': 'glowPulse 2s ease-in-out infinite',
        'float': 'float 3s ease-in-out infinite',
        'gradient-shift': 'gradientShift 8s ease infinite',
        'scale-in': 'scaleIn 0.2s cubic-bezier(0.34, 1.56, 0.64, 1)',
        'slide-up-sm': 'slideUpSmall 0.25s ease both',
        'fade-in': 'fadeIn 0.2s ease both',
        'slide-in-right': 'slideInRight 0.28s cubic-bezier(.4,0,.2,1)',
        'slide-in-left': 'slideInLeft 0.28s cubic-bezier(.4,0,.2,1)',
      },
      keyframes: {
        blink: {
          '0%, 80%, 100%': { opacity: '0.3' },
          '40%': { opacity: '1' },
        },
        'pulse-badge': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.5' },
        },
        shimmer: {
          '0%': { backgroundPosition: '200% 0' },
          '100%': { backgroundPosition: '-200% 0' },
        },
        slideIn: {
          from: { transform: 'translateX(20px)', opacity: '0' },
          to: { transform: 'translateX(0)', opacity: '1' },
        },
        glowPulse: {
          '0%, 100%': { boxShadow: '0 0 4px rgba(217,119,6,0.2)' },
          '50%': { boxShadow: '0 0 12px rgba(217,119,6,0.5)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-4px)' },
        },
        gradientShift: {
          '0%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
          '100%': { backgroundPosition: '0% 50%' },
        },
        scaleIn: {
          '0%': { transform: 'scale(0.9)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        slideUpSmall: {
          '0%': { transform: 'translateY(4px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideInRight: {
          '0%': { transform: 'translateX(40px)', opacity: '0' },
          '100%': { transform: 'translateX(0)', opacity: '1' },
        },
        slideInLeft: {
          '0%': { transform: 'translateX(-40px)', opacity: '0' },
          '100%': { transform: 'translateX(0)', opacity: '1' },
        },
      },
    },
  },
  plugins: [],
};
