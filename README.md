# nodejs-tutorial-hello-world

A minimal HTTP server built from nothing but Node.js built-in modules. It answers one endpoint,
`GET /hello`, with the plain-text body `Hello world`, and answers every other method and path with
`404 Not Found`. Every request is logged to the console as it arrives, the port is configurable
through a single environment variable, and CTRL+C shuts the process down cleanly.

## Purpose

The project demonstrates the complete `http` request/response cycle with nothing between the reader
and the platform:

- One server created with `http.createServer(requestListener)` and bound with `server.listen(port)`.
- Exact route matching: `GET /hello` answers `200` with `Hello world`; every other method and path
  answers `404` with `Not Found`.
- Plain-text responses carrying `Content-Type: text/plain`, written in one call that closes the
  response stream.
- One log line per request, written before the route is matched.
- The port read from `PORT`, validated, and reported with an actionable message when it is invalid.
- Bind failures reported as actionable messages, with exit status 1.
- Graceful shutdown on `SIGINT` (CTRL+C), leaving the process with exit status 0.

The whole application lives in one file, `server.js`. There is no framework, no middleware, no
router and no third-party dependency: the only import is the built-in `node:http` module, so reading
`server.js` from top to bottom is reading the whole program. Signal handling, request logging and
response writing are all visible in it, unobscured by any abstraction.

The project is three files:

| File | Purpose |
|------|---------|
| `server.js` | The whole application |
| `package.json` | npm metadata and the `npm start` entry point |
| `README.md` | This document |

## Prerequisites

Node.js v18.0.0 or newer. Check the installed version:

```bash
node --version
```

```text
v18.0.0
```

Any higher version works too; the output above is the floor, not a requirement. `package.json`
asserts the same floor in `engines.node` as `">=18.0.0"`. npm treats that field as advisory, so it
is the code, not the manifest, that keeps the program valid on 18.0.0 and every later release.

npm is needed only for the optional `npm start` command. Running `node server.js` needs nothing
beyond the Node.js runtime.

`curl` is needed only for the requests documented in the Testing and Bind failure sections below.
The server itself never calls it. Check that it is installed:

```bash
curl --version
```

Any output means it is available: the first line begins with `curl` followed by the version. If
your shell reports `command not found`, install `curl` with your platform's package manager before
running those commands. It is not needed to start the server.

## Installation

None.

The project has zero dependencies, so there is nothing to download and no install step: no package
installation, no build, no generated artefacts. Copy the three files and run them.

## Execution

Start the server through the entry point:

```bash
node server.js
```

Or start it through npm:

```bash
npm start
```

Both run the same entry point: `main` and `scripts.start` in `package.json` both name `server.js`.
On a successful bind the server prints:

```text
Server listening on port 3000
```

`npm start` prints npm's own `> nodejs-tutorial-hello-world@1.0.0 start` and `> node server.js`
banner lines first, then the same startup line.

The process then stays in the foreground serving requests, so leave it running and open a second
terminal for the requests below. The server listens on all interfaces — `server.listen(port)` is
given no host, so it binds the unspecified address, IPv6 `::` with IPv4 fallback — and both
`http://localhost:3000/` and `http://127.0.0.1:3000/` reach it. Any other host that can route to
this machine can reach the port as well, so run the server only on a network you trust.

## Testing

The project has no automated test suite and no test script, since it has no dependencies and
`package.json` carries only `start`. Exercise the running server with `curl` from a second
terminal.

Request the endpoint:

```bash
curl http://localhost:3000/hello
```

```text
Hello world
```

Request a path that does not exist; `-i` also prints the response headers:

```bash
curl -i http://localhost:3000/invalid
```

```text
HTTP/1.1 404 Not Found
Content-Type: text/plain

Not Found
```

Send the endpoint a different method:

```bash
curl -i -X POST http://localhost:3000/hello
```

```text
HTTP/1.1 404 Not Found
Content-Type: text/plain

Not Found
```

The status line, the `Content-Type` line and the body are the fixed part of a response. Node adds
the remaining headers itself (`Date`, `Connection` and the transfer framing), so those lines differ
between requests and are not shown here.

Matching is exact, so the method must be exactly `GET` and the path must be exactly `/hello`. The
one thing that does not affect the outcome is the query string: it is stripped before the request
path is logged and matched, so a request for `/hello` with a query string still matches.

```bash
curl -i 'http://localhost:3000/hello?anything=1'
```

```text
HTTP/1.1 200 OK
Content-Type: text/plain

Hello world
```

These requests all answer `404` with the body `Not Found`:

- `POST /hello`, `PUT /hello`, `DELETE /hello` — the method is not `GET`.
- `GET /hello/` — the trailing slash is part of the path.
- `GET /Hello` — paths are case-sensitive.
- `GET /` — there is no root route.

## Expected output

The exact strings the server produces, to compare your terminal against:

**Startup.** One line on stdout once the port is bound:

```text
Server listening on port 3000
```

**Requests.** One line per request on stdout, written as the request arrives and before the route is
matched, in the form `<ISO-8601 timestamp> <HTTP method> <request path>`:

```text
2025-01-15T10:23:44.123Z GET /hello
2025-01-15T10:23:45.008Z GET /invalid
2025-01-15T10:23:45.412Z POST /hello
```

The timestamp is ISO-8601 in UTC, produced by `Date.prototype.toISOString()`. Fields are separated
by single spaces. The path is the request path with any query string removed, so a request for
`/hello?probe=1` logs as `GET /hello`.

**The 200 response.** `GET /hello` answers:

```text
HTTP/1.1 200 OK
Content-Type: text/plain

Hello world
```

**The 404 response.** Every other method and path answers:

```text
HTTP/1.1 404 Not Found
Content-Type: text/plain

Not Found
```

Both bodies are written without a trailing newline, and `Content-Type` is exactly `text/plain`,
with no `charset` parameter.

## Shutdown

Press CTRL+C in the terminal running the server. The last two log lines are:

```text
Received SIGINT, shutting down
Server closed
```

The server process then exits with status 0, so a shell where `node server.js` was the foreground
command reports 0. When you started it with `npm start`, npm is the foreground process and reports
the signal it received instead — exit status 130 on Linux and macOS — after the server has
closed. On shutdown the listener stops accepting new connections, the connections still open are
destroyed, and the port is released straight away, so the same command starts again without waiting
for a timeout.

## Environment variable configuration

`PORT` is the only configuration the server reads, and it is read once at startup.

| `PORT` | Behaviour |
|--------|-----------|
| unset, empty, or whitespace only | uses the default, `3000` |
| a digits-only integer from `1024` to `65535` | uses that port |

Choose the port for a single run by setting the variable in front of the command:

```bash
PORT=4000 node server.js
```

```text
Server listening on port 4000
```

Any value that is not a digits-only integer inside that range is refused with one message and exit
status 1, and no server is started:

```bash
PORT=80 node server.js
```

```text
Invalid PORT "80": PORT must be an integer between 1024 and 65535. Unset PORT to use the default of 3000.
```

Every rejection uses that same wording, with your value in place of `80`:

| Value | Result |
|-------|--------|
| `80` | `Invalid PORT "80": ...`, exit status 1 |
| `65536` | `Invalid PORT "65536": ...`, exit status 1 |
| `abc` | `Invalid PORT "abc": ...`, exit status 1 |
| `3000.5` | `Invalid PORT "3000.5": ...`, exit status 1 |
| `+3000` | `Invalid PORT "+3000": ...`, exit status 1 |
| `0x0BB8` | `Invalid PORT "0x0BB8": ...`, exit status 1 |
| `3e3` | `Invalid PORT "3e3": ...`, exit status 1 |

A value must be digits only: no sign, no decimal point, no exponent and no hexadecimal form. The
accepted range starts at `1024`, so every privileged port is refused and the server never binds one.

## Bind failure

One process at a time can listen on a port. Start a second server on a port the first one already
holds — `PORT=3000 node server.js` in a second terminal while the first is running — and the
second prints one line to stderr and exits with status 1:

```bash
PORT=3000 node server.js
```

```text
Failed to start server: port 3000 is already in use. Stop the process using it or set PORT to a free port between 1024 and 65535.
```

The server already holding the port is unaffected and keeps answering requests:

```bash
curl http://localhost:3000/hello
```

```text
Hello world
```

Stop the process using the port, or start the second instance on a free port between `1024` and
`65535`.
