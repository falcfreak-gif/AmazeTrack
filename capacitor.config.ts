const config = {
  appId: 'com.amazetrack.app',
  appName: 'AmazeTrack',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    GoogleAuth: {
      scopes: ['profile', 'email'],
      serverClientId: '908099824186-1bmt24ddhqe9g0cqj5240bgho8d3s8ou.apps.googleusercontent.com',
      forceCodeForRefreshToken: true,
    },
  },
};

export default config;

