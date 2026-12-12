#!/usr/bin/env bash
# Run the Kompass data agents in the background, so you can close the terminal and work on other things.
#
#   ./agents.sh start            all 213 universities, continuously (main --all + collector + verifier)
#   ./agents.sh start <slug>     one university only
#   ./agents.sh status           are the workers alive? + progress summary
#   ./agents.sh logs             follow all three logs (Ctrl-C stops following, not the agents)
#   ./agents.sh stop             graceful stop: each job in progress goes back to its queue
#
# Settings come from .env and the environment: COLLECTORS (collector workers, default 1), LANGUAGE (default en),
# plus BUDGET_USD, QUEUE_TARGET, LIMIT_PAUSE_MINUTES, POLL_SECONDS (see tools/agent-worker.mjs).
# On macOS, `caffeinate -i` keeps the Mac from idle-sleeping while the workers run. Closing the lid still sleeps
# most Macs, so leave it open (or plugged in with an external display).
set -uo pipefail
cd "$(dirname "$0")"

RUN_DIR="work/run"; LOG_DIR="work/logs"
mkdir -p "$RUN_DIR" "$LOG_DIR"
LANGUAGE="${LANGUAGE:-en}"
COLLECTORS="${COLLECTORS:-1}"

alive() { [ -f "$1" ] && kill -0 "$(cat "$1")" 2>/dev/null; }

start_worker() { # name, then the worker's arguments
  local name="$1"; shift
  local pidfile="$RUN_DIR/$name.pid"
  if alive "$pidfile"; then echo "  $name is already running (pid $(cat "$pidfile"))"; return; fi
  # The loop restarts a worker that crashes; it ends when ./agents.sh stop creates work/run/STOP.
  nohup bash -c "
    while [ ! -f '$RUN_DIR/STOP' ]; do
      node tools/agent-worker.mjs $* >> '$LOG_DIR/$name.log' 2>&1 &
      echo \$! > '$RUN_DIR/$name.child'
      wait \$!
      [ -f '$RUN_DIR/STOP' ] && break
      echo \"[\$(date +%T)] $name stopped unexpectedly; restarting in 15 s\" >> '$LOG_DIR/$name.log'
      sleep 15
    done
  " >/dev/null 2>&1 &
  echo $! > "$pidfile"
  echo "  started $name (log: $LOG_DIR/$name.log)"
}

case "${1:-}" in
  start)
    rm -f "$RUN_DIR/STOP"
    command -v claude >/dev/null 2>&1 || [ -n "${CLAUDE_BIN:-}" ] || { echo "Claude Code (claude) is not on your PATH."; exit 1; }
    if [ -n "${ANTHROPIC_API_KEY:-}" ]; then
      echo "ANTHROPIC_API_KEY is set: Claude Code would bill that key instead of your subscription. Unset it first."; exit 1
    fi
    if [ -n "${2:-}" ]; then start_worker main main --institution "$2" --language "$LANGUAGE"
    else start_worker main main --all --language "$LANGUAGE"; fi
    for ((i = 1; i <= COLLECTORS; i++)); do start_worker "collector$i" collector; done
    start_worker verifier verifier
    if command -v caffeinate >/dev/null 2>&1; then   # macOS: no idle sleep while the main worker lives
      nohup caffeinate -i -w "$(cat "$RUN_DIR/main.pid")" >/dev/null 2>&1 &
    fi
    echo "Running in the background. Check with ./agents.sh status, stop with ./agents.sh stop."
    ;;
  stop)
    touch "$RUN_DIR/STOP"
    for child in "$RUN_DIR"/*.child; do
      [ -f "$child" ] || continue
      kill -TERM "$(cat "$child")" 2>/dev/null && echo "  stopping $(basename "$child" .child)…"
    done
    for _ in $(seq 1 60); do
      busy=0
      for pidfile in "$RUN_DIR"/*.pid; do [ -f "$pidfile" ] && alive "$pidfile" && busy=1; done
      [ "$busy" = 0 ] && break
      sleep 1
    done
    rm -f "$RUN_DIR"/*.pid "$RUN_DIR"/*.child
    echo "Stopped. Jobs in progress went back to their queues; ./agents.sh start resumes."
    ;;
  status)
    for pidfile in "$RUN_DIR"/*.pid; do
      [ -f "$pidfile" ] || { echo "No workers running."; break; }
      name="$(basename "$pidfile" .pid)"
      if alive "$pidfile"; then echo "  $name: running"; else echo "  $name: NOT running"; fi
    done
    node tools/queue.mjs summary
    ;;
  logs)
    tail -n 20 -f "$LOG_DIR"/*.log
    ;;
  *)
    sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'
    exit 2
    ;;
esac
