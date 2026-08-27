/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Brand palette — DARK BLUE (trust, premium, professionalism)
        brand: {
          50: '#eef3fb',
          100: '#d6e1f5',
          200: '#adc2ea',
          300: '#7f9cdb',
          400: '#5273c7',
          500: '#3151ab',
          600: '#243d89',
          700: '#1b2f6e',
          800: '#132250',
          900: '#0d1836',
          950: '#070e21',
        },
        // Accent palette — DARK ORANGE (energy, warmth, CTAs)
        accent: {
          50: '#fdf3ec',
          100: '#fbe0cd',
          200: '#f5c19b',
          300: '#ee9c60',
          400: '#e87b33',
          500: '#d95f18', // dark orange
          600: '#bd4a10',
          700: '#983811',
          800: '#7b2f14',
          900: '#652a15',
        },
      },
      fontFamily: {
        sans: ['Poppins', 'system-ui', 'sans-serif'],
        display: ['Sora', 'Poppins', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 18px 50px -18px rgba(13, 24, 54, 0.45)',
        glow: '0 12px 40px -8px rgba(217, 95, 24, 0.55)',
        'glow-blue': '0 14px 44px -12px rgba(27, 47, 110, 0.6)',
      },
      backgroundSize: {
        200: '200% 200%',
      },
      keyframes: {
        float: {
          '0%,100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-14px)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        blob: {
          '0%,100%': { transform: 'translate(0px, 0px) scale(1)' },
          '33%': { transform: 'translate(30px, -30px) scale(1.12)' },
          '66%': { transform: 'translate(-20px, 20px) scale(0.94)' },
        },
        gradient: {
          '0%,100%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
        },
        glow: {
          '0%,100%': { boxShadow: '0 10px 30px -10px rgba(217,95,24,0.5)' },
          '50%': { boxShadow: '0 14px 50px -8px rgba(217,95,24,0.85)' },
        },
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(16px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        // Quick Service section — fast, energetic motion, same brand colors.
        'bolt-shake': {
          '0%, 100%': { transform: 'rotate(0deg) scale(1)' },
          '20%': { transform: 'rotate(-10deg) scale(1.08)' },
          '40%': { transform: 'rotate(8deg) scale(0.96)' },
          '60%': { transform: 'rotate(-6deg) scale(1.05)' },
          '80%': { transform: 'rotate(4deg) scale(1)' },
        },
        flash: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.45' },
        },
        'pulse-ring': {
          '0%': { boxShadow: '0 0 0 0 rgba(217,95,24,0.6)' },
          '70%': { boxShadow: '0 0 0 14px rgba(217,95,24,0)' },
          '100%': { boxShadow: '0 0 0 0 rgba(217,95,24,0)' },
        },
        'speed-lines': {
          '0%': { backgroundPosition: '0 0' },
          '100%': { backgroundPosition: '-200px 0' },
        },
      },
      animation: {
        float: 'float 6s ease-in-out infinite',
        'float-slow': 'float 9s ease-in-out infinite',
        blob: 'blob 16s ease-in-out infinite',
        gradient: 'gradient 8s ease infinite',
        glow: 'glow 3.2s ease-in-out infinite',
        marquee: 'marquee 32s linear infinite',
        'fade-up': 'fade-up 0.6s ease-out both',
        'bolt-shake': 'bolt-shake 1.6s ease-in-out infinite',
        flash: 'flash 1.1s ease-in-out infinite',
        'pulse-ring': 'pulse-ring 1.8s cubic-bezier(0.4,0,0.6,1) infinite',
        'speed-lines': 'speed-lines 0.6s linear infinite',
        shimmer: 'shimmer 1.8s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
