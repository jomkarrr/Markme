// Metro config: pdf.js ships as .mjs files. MarkMe stages those two files
// as assets for the hidden local WebView instead of bundling pdf.js into
// the React Native JavaScript bundle. Adding 'mjs' to assetExts alone would
// also turn other packages' .mjs modules (e.g. Expo's URL polyfill) into
// assets, so the resolver below forces only pdf.js to assets and resolves
// every other .mjs file as source code.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.assetExts = [...new Set([...config.resolver.assetExts, 'mjs'])];

const PDFJS_ASSETS = {
  'pdfjs-dist/legacy/build/pdf.min.mjs': 'node_modules/pdfjs-dist/legacy/build/pdf.min.mjs',
  'pdfjs-dist/legacy/build/pdf.worker.min.mjs':
    'node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs',
};

const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const assetPath = PDFJS_ASSETS[moduleName];
  if (assetPath) {
    return {
      type: 'assetFiles',
      filePaths: [path.join(__dirname, assetPath)],
    };
  }

  const resolve = defaultResolveRequest ?? context.resolveRequest;
  const result = resolve(context, moduleName, platform);
  const resolvedMjsPath =
    result?.type === 'assetFiles'
      ? result.filePaths?.find((filePath) => filePath.endsWith('.mjs'))
      : result?.type === 'sourceFile' && result.filePath?.endsWith('.mjs')
        ? result.filePath
        : null;
  if (resolvedMjsPath) {
    // Not pdf.js: this .mjs file is real source code for the RN bundle.
    // Prefer the package's CommonJS build when one sits next to it.
    const mjsPath = resolvedMjsPath;
    const jsPath = mjsPath.replace(/\.mjs$/, '.js');
    return {
      type: 'sourceFile',
      filePath: fs.existsSync(jsPath) ? jsPath : mjsPath,
    };
  }
  return result;
};

module.exports = config;
