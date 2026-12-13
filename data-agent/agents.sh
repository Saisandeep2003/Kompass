#!/usr/bin/env bash
# Run the Kompass data agents in the background, so you can close the terminal and work on other things.
#
#   ./agents.sh windows          macOS: open 3 Terminal windows (main, collector, verifier), each showing its agent live
#   ./agents.sh start            all 213 universities, continuously, as hidden background processes
#   ./agents.sh start <slug>     one university only
#   ./agents.sh status           are the workers alive? + progress summary
#   ./agents.sh migrate          bring the database up to date (also done automatically by windows/start)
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

print_window_commands() {
  echo "  Window 1:  cd \"$(pwd)\" && node tools/agent-worker.mjs main --all --language $LANGUAGE"
  echo "  Window 2:  cd \"$(pwd)\" && node tools/agent-worker.mjs collector"
  echo "  Window 3:  cd \"$(pwd)\" && node tools/agent-worker.mjs verifier"
}

preflight() {
  command -v claude >/dev/null 2>&1 || [ -n "${CLAUDE_BIN:-}" ] || { echo "Claude Code (claude) is not on your PATH."; exit 1; }
  if [ -n "${ANTHROPIC_API_KEY:-}" ]; then
    echo "ANTHROPIC_API_KEY is set: Claude Code would bill that key instead of your subscription. Unset it first."; exit 1
  fi
  if pgrep -f '^node tools/agent-worker\.mjs' >/dev/null 2>&1; then
    echo "Agents are already running (see ./agents.sh status). Stop them first with ./agents.sh stop."; exit 1
  fi
  # Bring the database up to date (app tables + agent schema) before any agent writes to it.
  echo "Checking the database schema…"
  node tools/migrate.mjs >"$LOG_DIR/migrate.log" 2>&1 || { echo "Database migration failed; nothing was started. Details: $LOG_DIR/migrate.log"; cat "$LOG_DIR/migrate.log"; exit 1; }
  node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const a=[...(r.applied||[]),...(r.recorded_existing||[])];console.log("  database up to date"+(a.length?" (now applied: "+a.join(", ")+")":"")); if((r.changed_since_applied||[]).length) console.log("  warning: changed after being applied, not re-run: "+r.changed_since_applied.join(", "))' "$LOG_DIR/migrate.log" 2>/dev/null || true
}

case "${1:-}" in
  windows)
    preflight
    if ! command -v osascript >/dev/null 2>&1; then
      echo "Opening windows automatically needs macOS. Open three terminals yourself and run:"; print_window_commands; exit 1
    fi
    for role in "main --all --language $LANGUAGE" "collector" "verifier"; do
      # Each window: cd here, keep the Mac from idle-sleeping (caffeinate), run one agent in the foreground.
      osascript - "$(pwd)" "$role" <<'OSA' >/dev/null
on run argv
  set d to item 1 of argv
  set r to item 2 of argv
  tell application "Terminal"
    activate
    set t to do script "cd " & quoted form of d & " && caffeinate -i node tools/agent-worker.mjs " & r
    set custom title of t to "Kompass " & word 1 of r
  end tell
end run
OSA
      echo "  opened a Terminal window: $role"
    done
    echo "Minimise the windows to keep them running. Ctrl-C in a window stops that agent; ./agents.sh stop stops all."
    ;;
  start)
    preflight
    rm -f "$RUN_DIR/STOP"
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
    # Agents running in Terminal windows (./agents.sh windows) get the same graceful stop.
    if pgrep -f '^node tools/agent-worker\.mjs' >/dev/null 2>&1; then
      pkill -TERM -f '^node tools/agent-worker\.mjs' && echo "  stopping the agents in Terminal windows…"
      sleep 3
    fi
    echo "Stopped. Jobs in progress went back to their queues; ./agents.sh start resumes."
    ;;
  migrate)
    node tools/migrate.mjs "${@:2}"
    ;;
  status)
    for role in main collector verifier; do
      n=$(pgrep -f "^node tools/agent-worker\\.mjs $role" 2>/dev/null | wc -l | tr -d ' ')
      if [ "$n" -gt 0 ]; then echo "  $role: running ($n)"; else echo "  $role: NOT running"; fi
    done
    node tools/queue.mjs summary
    ;;
  logs)
    tail -n 20 -f "$LOG_DIR"/*.log
    ;;
  *)
    sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
    exit 2
    ;;
esac
