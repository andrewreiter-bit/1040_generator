#!/bin/bash
# Double-click in Finder to open the 1040 Generator in your browser. Close this window to stop it.
cd "$(dirname "$0")" || exit 1
if ! command -v npm >/dev/null 2>&1; then
  echo "Node.js isn't installed. Install it from https://nodejs.org (the LTS version), then double-click this file again."
  read -r -p "Press Return to close." _; exit 1
fi
if [ ! -d node_modules ]; then echo "First run: installing packages (a minute or two)..."; npm install || { read -r -p "npm install failed. Press Return to close." _; exit 1; }; fi
npm run ui
