const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

config.resolver.blockList = [
  /git demo\/.*/,
];

config.watchFolders = [__dirname];

module.exports = config;
