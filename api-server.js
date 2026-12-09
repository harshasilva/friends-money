// Keep the existing SQLite API server on an internal port while Next.js serves the web app.
process.env.PORT = process.env.API_PORT || '3001';
require('./server.js');
