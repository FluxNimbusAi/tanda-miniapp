const config = {
  plugins: [
    ['./scripts/postcss-strip-ui-kit-fonts.cjs', { wrapVendorLayer: 'v1' }],
    '@tailwindcss/postcss',
  ],
};

export default config;
