# OpenCode Custom Build - Quick Guide

Custom build scripts for installing your own version of OpenCode alongside the system version.

## 📦 Installation

### Option 1: Quick Install (Already Built)

```bash
./install-custom.sh --binary ./packages/opencode/dist/opencode-darwin-arm64/bin/opencode
```

### Option 2: Build & Install in One Step

```bash
./rebuild-custom.sh
```

This will:
1. Build opencode for your current platform
2. Install it to `~/.opencode-custom/bin/`
3. Add it to your PATH automatically

## 🔄 Rebuilding After Code Changes

Whenever you make changes to the codebase:

```bash
./rebuild-custom.sh
```

Or manually:

```bash
# 1. Build
cd packages/opencode
bun run build --single

# 2. Install
./install-custom.sh --binary ./dist/opencode-darwin-arm64/bin/opencode
```

## 📂 Installation Directory

Your custom build is installed to: `~/.opencode-custom/bin/`

## 🚀 Usage

```bash
opencode-custom              # Use your custom build
opencode-custom --version    # Check version
```

Compare with system version:

```bash
opencode --version           # System version: 1.2.6
opencode-custom --version    # Your custom build
```

## 🛠️ Advanced Options

### Install to Custom Directory

```bash
./install-custom.sh --binary ./dist/opencode-darwin-arm64/bin/opencode --dir ~/my-builds/opencode-dev
```

### Install Without Modifying PATH

```bash
./install-custom.sh --binary ./dist/opencode-darwin-arm64/bin/opencode --no-modify-path
```

## 📝 Script Locations

- **Installer**: `./install-custom.sh`
- **Rebuild Script**: `./rebuild-custom.sh`
- **Custom Binary**: `~/.opencode-custom/bin/opencode-custom`

## 🎯 What Gets Installed

- Binary: `~/.opencode-custom/bin/opencode-custom`
- PATH: Automatically added to `~/.zshrc` (or your shell config)
- Independent from system `opencode` installation

## 🆚 System vs Custom

| Feature | System | Custom |
|---------|--------|--------|
| Command | `opencode` | `opencode-custom` |
| Location | `~/.opencode/bin/` | `~/.opencode-custom/bin/` |
| Version | 1.2.6 | Your build |
| Updates | `curl -fsSL https://opencode.ai/install \| bash` | `./rebuild-custom.sh` |

## 💡 Tips

1. **Keep both versions**: The system and custom versions don't conflict
2. **Quick rebuild**: Just run `./rebuild-custom.sh` after code changes
3. **Compare versions**: Use `--version` flag to verify which one you're using
4. **Alias for convenience**: Add `alias opc='opencode-custom'` to your shell config

## 🔧 Troubleshooting

### Command not found

```bash
# Reload your shell
source ~/.zshrc

# Or use full path
~/.opencode-custom/bin/opencode-custom
```

### Build fails

```bash
# Ensure dependencies are installed
cd packages/opencode
bun install

# Then rebuild
cd ../..
./rebuild-custom.sh
```

## 📚 Resources

- Original OpenCode: https://opencode.ai
- Official docs: https://opencode.ai/docs
- Repository: https://github.com/anomalyco/opencode
