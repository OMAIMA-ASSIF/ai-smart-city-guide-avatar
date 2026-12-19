const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// Add GLB to asset extensions for 3D model loading
config.resolver.assetExts.push('glb', 'gltf');

// Enable unstable_enablePackageExports for lucide-react-native
config.resolver.unstable_enablePackageExports = true;

module.exports = withNativeWind(config, { input: './app/globals.css' })