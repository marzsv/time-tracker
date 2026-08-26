pid_file := ".just/dev.pid"
log_file := ".just/dev.log"

# Build the production app
build:
    #!/usr/bin/env bash
    set -euo pipefail
    export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" && nvm use >/dev/null
    npm run build

# Start the app in development mode
dev:
    #!/usr/bin/env bash
    set -euo pipefail
    export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" && nvm use >/dev/null
    npm run dev

# Start the production app (requires a previous build)
start:
    #!/usr/bin/env bash
    set -euo pipefail
    export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" && nvm use >/dev/null
    npm run start

# Build and start the production app
prod:
    #!/usr/bin/env bash
    set -euo pipefail
    export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" && nvm use >/dev/null
    npm run build
    npm run start

# Start the dev server in the background (logs to .just/dev.log, PID in .just/dev.pid)
dev-bg:
    #!/usr/bin/env bash
    set -euo pipefail
    mkdir -p .just

    if [ -f "{{pid_file}}" ] && kill -0 "$(cat {{pid_file}})" 2>/dev/null; then
        echo "Dev server already running (PID $(cat {{pid_file}}))"
        exit 0
    fi

    export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" && nvm use >/dev/null

    nohup npm run dev > "{{log_file}}" 2>&1 &
    echo $! > "{{pid_file}}"
    echo "Dev server started in background (PID $!), logs at {{log_file}}"

# Stop the background dev server
stop-bg:
    #!/usr/bin/env bash
    set -euo pipefail
    if [ -f "{{pid_file}}" ] && kill -0 "$(cat {{pid_file}})" 2>/dev/null; then
        kill "$(cat {{pid_file}})"
        rm -f "{{pid_file}}"
        echo "Dev server stopped"
    else
        echo "Dev server is not running"
    fi

# Tail the background dev server logs
logs-bg:
    tail -f "{{log_file}}"
