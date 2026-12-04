#!/bin/sh
# Linux / macOS: start FireCast.
cd "$(dirname "$0")"
exec node server.js "$@"
