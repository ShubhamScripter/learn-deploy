const express = require('express');
const os = require('os');

const config = require('./config');
const notesRouter = require('./routes/notes');

// We build the Express app in its own file (separate from the server that
// listens on a port) so tests can import the app without opening a real socket.
function createApp() {
  const app = express();
  app.use(express.json());

  // Tiny request logger. In a container, logs MUST go to stdout/stderr.
  // Docker, ECS and CloudWatch collect stdout automatically. Never write logs
  // to a file inside a container: the file disappears with the container.
  app.use((req, res, next) => {
    const started = Date.now();
    res.on('finish', () => {
      console.log(
        JSON.stringify({
          level: 'info',
          method: req.method,
          path: req.originalUrl,
          status: res.statusCode,
          ms: Date.now() - started,
        })
      );
    });
    next();
  });

  app.get('/', (req, res) => {
    res.json({
      message: 'Hello from a container!',
      version: config.version,
      env: config.env,
      // The hostname inside a container is its container ID. When you run
      // several copies behind a load balancer, refreshing this endpoint shows
      // the value changing -- that is how you SEE load balancing happening.
      servedBy: os.hostname(),
    });
  });

  // Health check. AWS (and Docker) call this repeatedly to decide whether the
  // container is alive. If it stops returning 200, the platform kills the
  // container and starts a new one. Keep it fast and dependency-free.
  app.get('/healthz', (req, res) => {
    res.status(200).json({ status: 'ok', uptimeSeconds: Math.round(process.uptime()) });
  });

    // Server ki jaankari. Debugging ke kaam aata hai.
  app.get('/api/info', (req, res) => {
    res.json({
      version: config.version,
      env: config.env,
      node: process.version,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
    });
  });

  app.use('/api/notes', notesRouter);

  app.use((req, res) => {
    res.status(404).json({ error: 'Not found', path: req.originalUrl });
  });

  return app;
}

module.exports = { createApp };
