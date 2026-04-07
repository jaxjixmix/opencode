#!/usr/bin/env bash
set -euo pipefail
APP=opencode-custom

MUTED='\033[0;2m'
RED='\033[0;31m'
ORANGE='\033[38;5;214m'
GREEN='\033[0;32m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

usage() {
    cat <<EOF
${CYAN}OpenCode Custom Installer${NC}

${MUTED}A custom build of OpenCode with your local modifications${NC}

Usage: install-custom.sh [options]

Options:
    -h, --help              Display this help message
    -b, --binary <path>     Install from a local binary (recommended)
        --no-modify-path    Don't modify shell config files (.zshrc, .bashrc, etc.)
        --dir <path>        Custom installation directory (default: $HOME/.opencode-custom)

Examples:
    # From local build (recommended)
    ./install-custom.sh --binary ./dist/opencode-darwin-arm64/bin/opencode

    # From current directory build
    cd packages/opencode
    bun run build --single
    ./install-custom.sh --binary ./dist/opencode-darwin-arm64/bin/opencode

    # Install to custom directory
    ./install-custom.sh --binary ./opencode --dir ~/my-custom-build
EOF
}

binary_path=""
no_modify_path=false
INSTALL_DIR="$HOME/.opencode-custom/bin"

while [[ $# -gt 0 ]]; do
    case "$1" in
        -h|--help)
            usage
            exit 0
            ;;
        -b|--binary)
            if [[ -n "${2:-}" ]]; then
                binary_path="$2"
                shift 2
            else
                echo -e "${RED}Error: --binary requires a path argument${NC}"
                exit 1
            fi
            ;;
        --no-modify-path)
            no_modify_path=true
            shift
            ;;
        --dir)
            if [[ -n "${2:-}" ]]; then
                INSTALL_DIR="$2/bin"
                shift 2
            else
                echo -e "${RED}Error: --dir requires a path argument${NC}"
                exit 1
            fi
            ;;
        *)
            echo -e "${ORANGE}Warning: Unknown option '$1'${NC}" >&2
            shift
            ;;
    esac
done

# Validate binary path if provided
if [ -n "$binary_path" ]; then
    if [ ! -f "$binary_path" ]; then
        echo -e "${RED}Error: Binary not found at ${binary_path}${NC}"
        exit 1
    fi

    if [ ! -x "$binary_path" ]; then
        echo -e "${ORANGE}Warning: Binary at ${binary_path} is not executable${NC}"
        echo -e "${MUTED}Making it executable...${NC}"
        chmod +x "$binary_path"
    fi
else
    echo -e "${RED}Error: --binary is required for custom builds${NC}"
    echo -e "${MUTED}Usage: ./install-custom.sh --binary <path-to-opencode-binary>${NC}"
    exit 1
fi

print_message() {
    local level=$1
    local message=$2
    local color=""

    case $level in
        info) color="${NC}" ;;
        success) color="${GREEN}" ;;
        warning) color="${ORANGE}" ;;
        error) color="${RED}" ;;
    esac

    echo -e "${color}${message}${NC}"
}

# Get version from binary
get_version() {
    local binary="$1"
    version=$("$binary" --version 2>/dev/null || echo "unknown")
    echo "$version"
}

BINARY_VERSION=$(get_version "$binary_path")

print_message info "\n${CYAN}╔════════════════════════════════════════════════════════╗${NC}"
print_message info "${CYAN}║${NC}  ${GREEN}OpenCode Custom Installer${NC}                        ${CYAN}║${NC}"
print_message info "${CYAN}╚════════════════════════════════════════════════════════╝${NC}"
echo ""
print_message info "${MUTED}Installing custom build of OpenCode${NC}"
print_message info "${MUTED}Version: ${NC}${BINARY_VERSION}"
print_message info "${MUTED}From: ${NC}${binary_path}"
print_message info "${MUTED}To: ${NC}${INSTALL_DIR}"
echo ""

# Create install directory
mkdir -p "$INSTALL_DIR"

# Create symlink to binary (copying doesn't work - binary must stay in dist/)
print_message info "${MUTED}Creating symlink to binary...${NC}"
# Get absolute path of binary
ABSOLUTE_BINARY_PATH="$(cd "$(dirname "$binary_path")" && pwd)/$(basename "$binary_path")"

# Remove old installation if it exists
rm -f "${INSTALL_DIR}/opencode-custom"

# Create symlink
ln -sf "$ABSOLUTE_BINARY_PATH" "${INSTALL_DIR}/opencode-custom"

# Verify installation
if [ ! -e "${INSTALL_DIR}/opencode-custom" ]; then
    print_message error "Installation failed - symlink not created"
    exit 1
fi

print_message success "${GREEN}✓ Binary installed successfully!${NC}"

add_to_path() {
    local config_file=$1
    local command=$2

    if grep -Fxq "$command" "$config_file"; then
        print_message info "Command already exists in $config_file, skipping write."
        return
    fi

    if [[ -w $config_file ]]; then
        echo -e "\n# opencode-custom" >> "$config_file"
        echo "$command" >> "$config_file"
        print_message success "${GREEN}✓${NC} ${MUTED}Successfully added ${NC}opencode-custom ${MUTED}to \$PATH in ${NC}$config_file"
    else
        print_message warning "Manually add the directory to $config_file (or similar):"
        print_message info "  $command"
    fi
}

XDG_CONFIG_HOME=${XDG_CONFIG_HOME:-$HOME/.config}

current_shell=$(basename "$SHELL")
case $current_shell in
    fish)
        config_files="$HOME/.config/fish/config.fish"
    ;;
    zsh)
        config_files="${ZDOTDIR:-$HOME}/.zshrc ${ZDOTDIR:-$HOME}/.zshenv $XDG_CONFIG_HOME/zsh/.zshrc $XDG_CONFIG_HOME/zsh/.zshenv"
    ;;
    bash)
        config_files="$HOME/.bashrc $HOME/.bash_profile $HOME/.profile $XDG_CONFIG_HOME/bash/.bashrc $XDG_CONFIG_HOME/bash/.bash_profile"
    ;;
    ash)
        config_files="$HOME/.ashrc $HOME/.profile /etc/profile"
    ;;
    sh)
        config_files="$HOME/.ashrc $HOME/.profile /etc/profile"
    ;;
    *)
        config_files="$HOME/.bashrc $HOME/.bash_profile $XDG_CONFIG_HOME/bash/.bashrc $XDG_CONFIG_HOME/bash/.bash_profile"
    ;;
esac

if [[ "$no_modify_path" != "true" ]]; then
    config_file=""
    for file in $config_files; do
        if [[ -f $file ]]; then
            config_file=$file
            break
        fi
    done

    if [[ -z $config_file ]]; then
        print_message warning "No config file found for $current_shell. You may need to manually add to PATH:"
        print_message info "  export PATH=$INSTALL_DIR:\$PATH"
    elif [[ ":$PATH:" != *":$INSTALL_DIR:"* ]]; then
        case $current_shell in
            fish)
                add_to_path "$config_file" "fish_add_path $INSTALL_DIR"
            ;;
            zsh|bash|ash|sh)
                add_to_path "$config_file" "export PATH=$INSTALL_DIR:\$PATH"
            ;;
            *)
                export PATH=$INSTALL_DIR:$PATH
                print_message warning "Manually add the directory to $config_file (or similar):"
                print_message info "  export PATH=$INSTALL_DIR:\$PATH"
            ;;
        esac
    fi
fi

if [ -n "${GITHUB_ACTIONS-}" ] && [ "${GITHUB_ACTIONS}" == "true" ]; then
    echo "$INSTALL_DIR" >> $GITHUB_PATH
    print_message info "Added $INSTALL_DIR to \$GITHUB_PATH"
fi

echo ""
print_message success "${GREEN}╔════════════════════════════════════════════════════════╗${NC}"
print_message success "${GREEN}║${NC}  ${CYAN}Installation Complete!${NC}                                ${GREEN}║${NC}"
print_message success "${GREEN}╚════════════════════════════════════════════════════════╝${NC}"
echo ""
print_message info "${MUTED}To use opencode-custom, run:${NC}"
echo ""
if [[ ":$PATH:" == *":$INSTALL_DIR:"* ]]; then
    echo -e "  ${GREEN}opencode-custom${NC}          ${MUTED}# Start using immediately${NC}"
else
    echo -e "  ${ORANGE}source ~/.zshrc${NC}         ${MUTED}# Reload your shell (or restart terminal)${NC}"
    echo -e "  ${GREEN}opencode-custom${NC}          ${MUTED}# Then use opencode-custom${NC}"
fi
echo ""
print_message info "${MUTED}Or with full path:${NC}"
echo -e "  ${CYAN}$INSTALL_DIR/opencode-custom${NC}"
echo ""
print_message info "${MUTED}Compare versions:${NC}"
echo -e "  ${MUTED}System: ${NC}opencode --version"
echo -e "  ${MUTED}Custom:  ${NC}opencode-custom --version"
echo ""
