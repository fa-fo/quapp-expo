const {getDefaultConfig} = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);
const {transformer, resolver} = config;

// Expo already maps 'react-native' to 'react-native-web' on web
const webAliases = {
    // only needed once @10play/react-native-web-webview is re-added (see ResourceContentScreen)
    'react-native-webview': '@10play/react-native-web-webview',
    'react-native/Libraries/Utilities/codegenNativeComponent':
        '@10play/react-native-web-webview/shim',
    'crypto': 'expo-crypto',
};

config.transformer = {
    ...transformer,
    // import .svg files as React components
    babelTransformerPath: require.resolve('react-native-svg-transformer/expo'),
};

config.resolver = {
    ...resolver,
    assetExts: resolver.assetExts.filter((ext) => ext !== 'svg'),
    sourceExts: [...resolver.sourceExts, 'svg'],
    resolveRequest: (context, moduleName, platform) => {
        const alias = platform === 'web' ? webAliases[moduleName] : undefined;
        return context.resolveRequest(context, alias ?? moduleName, platform);
    },
};

module.exports = config;
