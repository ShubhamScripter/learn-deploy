const { createApp } = require('./app');
const config = require('./config');

const app = createApp();

const server = app.listen(config.port, '0.0.0.0', () => {
  // Bind to 0.0.0.0, not 127.0.0.1. Inside a container, 127.0.0.1 means "only
  // reachable from within this container" -- Docker would not be able to
  // forward traffic to it and your app would look dead from the outside.
  console.log(
    JSON.stringify({
      level: 'info',
      msg: 'server started',
      port: config.port,
      env: config.env,
      version: config.version,
    })
  );
});

// Graceful shutdown. When AWS deploys a new version it sends SIGTERM to the old
// container and waits ~30s before force-killing it. Handling SIGTERM lets
// in-flight requests finish, so users never see a dropped connection mid-deploy.
function shutdown(signal) {
  console.log(JSON.stringify({ level: 'info', msg: `${signal} received, closing server` }));
  server.close(() => {
    console.log(JSON.stringify({ level: 'info', msg: 'server closed, exiting' }));
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
