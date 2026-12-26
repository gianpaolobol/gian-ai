const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// pdf-lib usa tslib, che Metro risolve in una versione vuota: si indica quella giusta.
const risolvi = config.resolver.resolveRequest;
config.resolver.resolveRequest = (contesto, nome, piattaforma) =>
  nome === 'tslib' ? { type: 'sourceFile', filePath: require.resolve('tslib/tslib.es6.js') } : (risolvi ?? contesto.resolveRequest)(contesto, nome, piattaforma);

module.exports = config;
