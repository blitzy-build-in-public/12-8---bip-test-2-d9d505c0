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
    const guidance = `PORT must be an integer between ${MIN_PORT} and ${MAX_PORT}. `
      + `Unset PORT to use the default of ${DEFAULT_PORT}.`;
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

// Runs the request pipeline of parse, log, match and respond, behind a fault guard.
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

    // The fault path is guarded in turn, so a failure while reporting or answering a fault
    // destroys the connection instead of escaping the 'request' listener.
    try {
      const requestPath = parseRequestPath(req.url);
      const detail = error && error.message ? error.message : String(error);
      console.error(`Failed to handle ${req.method} ${requestPath}: ${detail}`);
      sendPlainText(res, 500, INTERNAL_ERROR_BODY);
    } catch {
      res.destroy();
    }
  }
}

// Answers a CONNECT request on its raw socket, since Node never passes CONNECT to handleRequest.
function handleConnect(req, socket) {
  try {
    logRequest(req.method, parseRequestPath(req.url));
    if (!socket.destroyed) {
      socket.end('HTTP/1.1 404 Not Found\r\n'
        + `Content-Type: ${CONTENT_TYPE}\r\nContent-Length: ${NOT_FOUND_BODY.length}\r\n`
        + `Connection: close\r\n\r\n${NOT_FOUND_BODY}`);
    }
  } catch {
    socket.destroy();
  }
}

// Reports a bind failure as an actionable stderr line and marks the exit status as failed.
function handleServerError(error) {
  if (error.code === 'EADDRINUSE') {
    const guidance = 'Stop the process using it or set PORT to a free port '
      + `between ${MIN_PORT} and ${MAX_PORT}.`;
    console.error(`Failed to start server: port ${error.port} is already in use. ${guidance}`);
  } else if (error.code === 'EACCES') {
    console.error(`Failed to start server: port ${error.port} requires elevated privileges. `
      + `Choose a port between ${MIN_PORT} and ${MAX_PORT}.`);
  } else {
    console.error(`Failed to start server: ${error.code} ${error.message}`);
  }

  process.exitCode = 1;
}

// Stops accepting connections, drops the open ones, and lets the process exit with status 0.
function shutdown(server, sockets, signal) {
  console.log(`Received ${signal}, shutting down`);

  // The listener is closed first so no connection can be accepted into the Set after the sweep
  // below. Sockets are then destroyed by hand because server.close() alone would keep the process
  // alive until idle keep-alive connections time out on Node 18.0.0.
  server.close(() => {
    console.log('Server closed');
    // process.exitCode is set rather than process.exit() called, so buffered output flushes.
    process.exitCode = 0;
  });

  for (const socket of sockets) {
    socket.destroy();
  }
  sockets.clear();
}

// Resolves configuration, starts the server, and wires connection, error and signal handling
// in the order their handlers require.
function startServer() {
  // A console stream reports a write failure asynchronously, so the request handler's try/catch
  // never sees it and an unhandled 'error' event on it would end the process. Attaching a handler
  // keeps the process serving, and the first failure of either stream is reported once on the
  // other one so that losing the log lines is never silent.
  let streamFailureReported = false;

  process.stdout.on('error', (error) => {
    if (streamFailureReported) {
      return;
    }

    streamFailureReported = true;
    console.error(`Failed to write to stdout: ${error.code || 'unknown'}. `
      + 'Further stdout output is lost.');
  });

  process.stderr.on('error', (error) => {
    if (streamFailureReported) {
      return;
    }

    streamFailureReported = true;
    console.log(`Failed to write to stderr: ${error.code || 'unknown'}. `
      + 'Further stderr output is lost.');
  });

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

  // CONNECT arrives on its own event, so it needs its own listener for the catch-all response.
  server.on('connect', handleConnect);

  server.listen(resolvedPort.port, () => {
    console.log(`Server listening on port ${resolvedPort.port}`);
  });

  process.on('SIGINT', () => shutdown(server, trackedSockets, 'SIGINT'));
}

startServer();
