#!/bin/zsh
set -e
cd -- "${0:A:h}"

# Finder may start Terminal without the Node paths from the interactive shell.
if ! command -v pnpm >/dev/null || ! command -v node >/dev/null; then
  export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  if [[ -s "$NVM_DIR/nvm.sh" ]]; then
    source "$NVM_DIR/nvm.sh"
  fi
fi

if ! command -v pnpm >/dev/null || ! command -v node >/dev/null; then
  echo '未找到 Node.js 或 pnpm，请先安装后重试。'
  exit 1
fi

exec pnpm run cf:deploy "$@"
