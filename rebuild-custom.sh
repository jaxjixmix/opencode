#!/usr/bin/env bash
set -euo pipefail

MUTED='\033[0;2m'
RED='\033[0;31m'
GREEN='\033[0;32m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

echo -e "${CYAN}╔════════════════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║${NC}  ${GREEN}Rebuild & Reinstall OpenCode Custom${NC}              ${CYAN}║${NC}"
echo -e "${CYAN}╚════════════════════════════════════════════════════════╝${NC}"
echo ""

# Get script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PACKAGE_DIR="$SCRIPT_DIR/packages/opencode"

if [ ! -d "$PACKAGE_DIR" ]; then
    echo -e "${RED}Error: opencode package directory not found at $PACKAGE_DIR${NC}"
    exit 1
fi

echo -e "${MUTED}Working directory: ${NC}$PACKAGE_DIR"
echo ""

cd "$PACKAGE_DIR"

echo -e "${MUTED}[1/3] Building opencode...${NC}"
bun run build --single

echo ""
echo -e "${MUTED}[2/3] Detecting platform...${NC}"
raw_os=$(uname -s)
os=$(echo "$raw_os" | tr '[:upper:]' '[:lower:]')
case "$raw_os" in
  Darwin*) os="darwin" ;;
  Linux*) os="linux" ;;
  MINGW*|MSYS*|CYGWIN*) os="windows" ;;
esac

arch=$(uname -m)
if [[ "$arch" == "aarch64" ]]; then
  arch="arm64"
fi
if [[ "$arch" == "x86_64" ]]; then
  arch="x64"
fi

BINARY_PATH="$PACKAGE_DIR/dist/opencode-$os-$arch/bin/opencode"

if [ ! -f "$BINARY_PATH" ]; then
    echo -e "${RED}Error: Build failed - binary not found at $BINARY_PATH${NC}"
    exit 1
fi

echo -e "${GREEN}✓${NC} ${MUTED}Platform: ${NC}$os-$arch"
echo -e "${GREEN}✓${NC} ${MUTED}Binary: ${NC}$BINARY_PATH"
echo ""

echo -e "${MUTED}[3/3] Running custom installer...${NC}"
"$SCRIPT_DIR/install-custom.sh" --binary "$BINARY_PATH"

echo ""
echo -e "${GREEN}╔════════════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║${NC}  ${CYAN}Rebuild Complete!${NC}                                   ${GREEN}║${NC}"
echo -e "${GREEN}╚════════════════════════════════════════════════════════╝${NC}"
echo ""
echo -e "${MUTED}Your custom opencode is ready to use!${NC}"
echo ""
