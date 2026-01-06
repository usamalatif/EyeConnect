const path = require('path');
const CopyPlugin = require('copy-webpack-plugin');

module.exports = {
  mode: process.env.NODE_ENV || 'development',
  devtool: 'source-map',

  entry: {
    'content/early-override': './src/content/early-override.ts',
    'content/injector': './src/content/injector.ts',
    'content/relay': './src/content/relay.ts',
    'content/main': './src/content/main.ts',
    'content/trusted-types-policy': './src/content/trusted-types-policy.ts',
    'offscreen/processor': './src/offscreen/processor.ts',
    'background/service-worker': './src/background/service-worker.ts',
    'popup/popup': './src/popup/popup.ts',
  },

  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: '[name].js',
    clean: true,
  },

  module: {
    rules: [
      {
        test: /\.ts$/,
        use: 'ts-loader',
        exclude: /node_modules/,
      },
    ],
  },

  resolve: {
    extensions: ['.ts', '.js'],
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },

  plugins: [
    new CopyPlugin({
      patterns: [
        { from: 'manifest.json', to: 'manifest.json' },
        { from: 'src/popup/popup.html', to: 'popup/popup.html' },
        { from: 'src/popup/popup.css', to: 'popup/popup.css' },
        { from: 'src/offscreen/processor.html', to: 'offscreen/processor.html' },
        { from: 'assets', to: 'assets' },
      ],
    }),
  ],

  optimization: {
    minimize: process.env.NODE_ENV === 'production',
  },
};
