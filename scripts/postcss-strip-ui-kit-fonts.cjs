// Wave V3 (VPGVD): @worldcoin/mini-apps-ui-kit-react/styles.css ships six
// @font-face rules pointing to https://mini-apps-ui-kit.world.org/fonts/TWKLausanne-*.woff2.
// TandaBill self-hosts Geist (BATON-C-16) and enforces strict "font-src 'self' data:" CSP;
// Chromium logs 6 CSP console errors & DevTools Issues at stylesheet parse time unless
// those unused external @font-face blocks are stripped during PostCSS compilation.
function stripRemoteUiKitFonts() {
  return {
    postcssPlugin: 'strip-remote-ui-kit-fonts',
    AtRule: {
      'font-face'(atRule) {
        const hasRemoteUiKitFont =
          Array.isArray(atRule.nodes) &&
          atRule.nodes.some(
            (node) =>
              node.type === 'decl' &&
              node.prop === 'src' &&
              typeof node.value === 'string' &&
              node.value.includes('mini-apps-ui-kit.world.org/fonts/'),
          );
        if (hasRemoteUiKitFont) {
          atRule.remove();
        }
      },
    },
  };
}
stripRemoteUiKitFonts.postcss = true;

module.exports = stripRemoteUiKitFonts;
