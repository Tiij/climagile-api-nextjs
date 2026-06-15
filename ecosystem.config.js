module.exports = {
  apps: [{
    name: 'climagile-api',
    script: './.next/standalone/server.js',
    instances: 1,
    exec_mode: 'fork',
    env: {
      NODE_ENV: 'production',
      PORT: 3000,
    },
    max_memory_restart: '512M',
    error_file: './logs/error.log',
    out_file: './logs/access.log',
  }]
};
