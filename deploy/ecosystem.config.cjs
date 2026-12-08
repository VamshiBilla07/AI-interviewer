module.exports = {
  apps: [
    {
      name: 'honu-api',
      script: 'backend/server.mjs',
      cwd: __dirname + '/..',
      env: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: '8787',
        HONU_PROXY_ADDRESS: '127.0.0.1',
      },
      restart_delay: 3000,
      max_restarts: 20,
    },
    {
      name: 'honu-voice',
      script: 'bash',
      args: ['worker/start.sh'],
      cwd: __dirname + '/..',
      env: {
        NODE_ENV: 'production',
        HONU_API_URL: 'http://127.0.0.1:8787',
      },
      restart_delay: 5000,
      max_restarts: 20,
    },
  ],
};
