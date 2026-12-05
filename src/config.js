// All configuration comes from environment variables.
// This is the #1 rule of containerized apps: the SAME image must be able to run
// on your laptop, in staging and in production. The only thing that changes is
// the environment it is given. Never hard-code a port, URL or secret.
module.exports = {
  port: parseInt(process.env.PORT || '3000', 10),
  env: process.env.NODE_ENV || 'development',
  // Injected at build time by the CI pipeline so a running container can tell
  // you exactly which git commit it was built from. Hugely useful in real life.
  version: process.env.APP_VERSION || 'local-dev',
};
