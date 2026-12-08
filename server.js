'use strict';

const http = require('node:http');

const DEFAULT_PORT = 3000;
const MIN_PORT = 1024;
const MAX_PORT = 65535;
const CONTENT_TYPE = 'text/plain';
const HELLO_PATH = '/hello';
const HELLO_BODY = 'Hello world';
const NOT_FOUND_BODY = 'Not Found';
const INTERNAL_ERROR_BODY = 'Internal Server Error';

// Turns the raw PORT value into a usable port number or a printable configuration error.
function resolvePort(rawValue) {
  const trimmed = typeof rawValue === 'string' ? rawValue.trim() : '';

  if (trimmed === '') {
    return { port: DEFAULT_PORT };
  }

  const portNumber = Number(trimmed);
  const isDigitsOnly = /^[0-9]+$/.test(trimmed);

  if (!isDigitsOnly || !Number.isInteger(portNumber) || portNumber < MIN_PORT ||
    portNumber > MAX_PORT) {
    const guidance = 'PORT must be an integer between 1024 and 65535. '
      + 'Unset PORT to use the default of 3000.';
    return { error: `Invalid PORT "${trimmed}": ${guidance}` };
  }

  return { port: portNumber };
}

// Reduces req.url to the bare request path used for both logging and route matching.
function parseRequestPath(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return '/';
  }

  // The query string is stripped before matching so /hello?probe=1 routes exactly like /hello.
  return rawUrl.split('?')[0];
}

// Writes the single per-request log line, before any routing decision is taken.
function logRequest(method, path) {
  console.log(`${new Date().toISOString()} ${method} ${path}`);
}

// Writes one plain-text response and closes its stream, so no response is left open.
function sendPlainText(res, statusCode, body) {
  res.writeHead(statusCode, { 'Content-Type': CONTENT_TYPE });
  res.end(body);
}

// Runs the request pipeline - parse, log, match, respond - behind a fault guard.
function handleRequest(req, res) {
  try {
    const requestPath = parseRequestPath(req.url);
    logRequest(req.method, requestPath);

    if (req.method === 'GET' && requestPath === HELLO_PATH) {
      sendPlainText(res, 200, HELLO_BODY);
      return;
    }

    sendPlainText(res, 404, NOT_FOUND_BODY);
  } catch (error) {
    if (res.headersSent) {
      return res.destroy();
    }

    const requestPath = parseRequestPath(req.url);
    const detail = error && error.message ? error.message : String(error);
    console.error(`Failed to handle ${req.method} ${requestPath}: ${detail}`);
    sendPlainText(res, 500, INTERNAL_ERROR_BODY);
  }
}

// Reports a bind failure as an actionable stderr line and marks the exit status as failed.
function handleServerError(error) {
  if (error.code === 'EADDRINUSE') {
    const guidance = 'Stop the process using it or set PORT to a free port '
      + 'between 1024 and 65535.';
    console.error(`Failed to start server: port ${error.port} is already in use. ${guidance}`);
  } else if (error.code === 'EACCES') {
    console.error(`Failed to start server: port ${error.port} requires elevated privileges. `
      + 'Choose a port between 1024 and 65535.');
  } else {
    console.error(`Failed to start server: ${error.code} ${error.message}`);
  }

  process.exitCode = 1;
}

// Stops accepting connections, drops the open ones, and lets the process exit with status 0.
function shutdown(server, sockets, signal) {
  console.log(`Received ${signal}, shutting down`);

  // Sockets are tracked and destroyed by hand because server.close() alone would keep the
  // process alive until idle keep-alive connections time out on Node 18.0.0.
  for (const socket of sockets) {
    socket.destroy();
  }
  sockets.clear();

  server.close(() => {
    console.log('Server closed');
    // process.exitCode is set rather than process.exit() called, so buffered output flushes.
    process.exitCode = 0;
  });
}

// Resolves configuration, starts the server, and wires request, connection, error and
// signal handling in the order the runtime contract requires.
function startServer() {
  const resolvedPort = resolvePort(process.env.PORT);

  if (resolvedPort.error) {
    console.error(resolvedPort.error);
    process.exitCode = 1;
    return;
  }

  const trackedSockets = new Set();
  const server = http.createServer(handleRequest);

  server.on('connection', (socket) => {
    trackedSockets.add(socket);
    socket.on('close', () => trackedSockets.delete(socket));
  });

  // The error handler is registered before listen() because bind failures are emitted
  // asynchronously on a later tick and a handler added afterwards would miss them.
  server.on('error', handleServerError);

  server.listen(resolvedPort.port, () => {
    console.log(`Server listening on port ${resolvedPort.port}`);
  });

  process.on('SIGINT', () => shutdown(server, trackedSockets, 'SIGINT'));
}

startServer();
