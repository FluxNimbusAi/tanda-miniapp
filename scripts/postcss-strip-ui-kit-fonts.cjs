// Wave V3 (VPGVD): @worldcoin/mini-apps-ui-kit-react/styles.css ships six
// @font-face rules pointing to https://mini-apps-ui-kit.world.org/fonts/TWKLausanne-*.woff2.
// TandaBill self-hosts Geist (BATON-C-16) and enforces strict "font-src 'self' data:" CSP;
// Chromium logs 6 CSP console errors & DevTools Issues at stylesheet parse time unless
// those unused external @font-face blocks are stripped during PostCSS compilation.
function stripRemoteUiKitFonts(_opts = {}) {
  void _opts;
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
          const root = atRule.root();
          if (root) {
            root.__isUiKitCss = true;
          }
          atRule.remove();
        }
      },
    },
    OnceExit(root, { AtRule }) {
      const file = String(root.source?.input?.file ?? '').replace(/\\/g, '/');
      const isUiKit = file.includes('mini-apps-ui-kit-react') || Boolean(root.__isUiKitCss);
      if (!isUiKit || root.__wrappedVendorLayer) {
        return;
      }
      root.__wrappedVendorLayer = true;
      const orderRule = new AtRule({
        name: 'layer',
        params: 'vendor, theme, base, components, utilities',
      });
      const wrapped = [];
      const preserved = [];
      for (const node of [...(root.nodes ?? [])]) {
        if (node.type === 'atrule' && (node.name === 'charset' || node.name === 'import')) {
          preserved.push(node);
        } else {
          wrapped.push(node);
        }
      }
      if (wrapped.length === 0) {
        return;
      }
      const vendorLayer = new AtRule({ name: 'layer', params: 'vendor' });
      for (const node of wrapped) {
        node.remove();
        vendorLayer.append(node);
      }
      const lastPreserved = preserved[preserved.length - 1];
      if (lastPreserved) {
        lastPreserved.after(orderRule);
        if (vendorLayer.nodes.length > 0) orderRule.after(vendorLayer);
      } else {
        if (vendorLayer.nodes.length > 0) root.prepend(vendorLayer);
        root.prepend(orderRule);
      }
    },
  };
}
stripRemoteUiKitFonts.postcss = true;

module.exports = stripRemoteUiKitFonts;
