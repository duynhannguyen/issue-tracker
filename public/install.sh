#!/bin/sh
# Installs the trk command line on macOS for the current user:
#   curl -fsSL https://issue-tracker-rose.vercel.app/install.sh | sh
# Run it again to upgrade.

# Everything is in a function, so that a cut download runs nothing.
install_trk() {
    set -eu

    base=${TRK_INSTALL_BASE_URL:-https://github.com/duynhannguyen/issue-tracker/releases/latest/download}
    dir=${TRK_INSTALL_DIR:-$HOME/.local/bin}

    [ "$(uname -s)" = Darwin ] || fail "This script is for only macOS. On Windows, use install.ps1."
    case $(uname -m) in
        arm64) arch=arm64 ;;
        x86_64)
            arch=amd64
            # A shell under Rosetta says x86_64 on an Apple chip.
            if [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then arch=arm64; fi
            ;;
        *) fail "trk has no build for $(uname -m)" ;;
    esac
    asset=trk_darwin_$arch

    temp=$(mktemp -d)
    trap 'rm -rf "$temp"' EXIT

    curl -fsSL "$base/checksums.txt" -o "$temp/checksums.txt" ||
        fail "Could not read the release. Is one published with a macOS build?"
    expected=$(awk -v name="$asset" '$2 == name || $2 == "*" name { print $1 }' "$temp/checksums.txt")
    [ -n "$expected" ] || fail "checksums.txt does not list $asset"

    curl -fsSL "$base/$asset" -o "$temp/trk"
    if command -v shasum >/dev/null 2>&1; then
        actual=$(shasum -a 256 "$temp/trk")
    else
        actual=$(sha256sum "$temp/trk")
    fi
    [ "${actual%% *}" = "$expected" ] ||
        fail "The download of $asset does not match its checksum. Nothing was installed."

    mkdir -p "$dir"
    chmod +x "$temp/trk"
    # A move replaces the file in one step, even while the old one runs.
    mv -f "$temp/trk" "$dir/trk"

    case ":$PATH:" in
        *":$dir:"*) ;;
        *) add_to_path ;;
    esac

    echo "Installed $("$dir/trk" version) in $dir"
    echo "Next: create a token at https://issue-tracker-rose.vercel.app/settings/tokens, then run: trk login"
}

add_to_path() {
    case ${SHELL:-} in
        */zsh) profile=$HOME/.zshrc ;;
        */bash) profile=$HOME/.bash_profile ;;
        *)
            echo "Add $dir to your PATH."
            return
            ;;
    esac
    line="export PATH=\"$dir:\$PATH\""
    if ! grep -qsF "$line" "$profile"; then
        printf '\n%s\n' "$line" >>"$profile"
    fi
    echo "Open a new terminal window to use trk."
}

fail() {
    echo "$1" >&2
    exit 1
}

install_trk
