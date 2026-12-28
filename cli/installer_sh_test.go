package main

import (
	"crypto/sha256"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// A small script stands in for the macOS program.
const shStandIn = "#!/bin/sh\necho trk 9.9.9\n"

type shInstall struct {
	t              *testing.T
	sh, home, stub string
	url            string
}

// newSHInstall serves a release, and fakes uname so the script sees this Mac.
func newSHInstall(t *testing.T, system, machine, asset, sum string) shInstall {
	t.Helper()
	sh, err := exec.LookPath("sh")
	if err != nil {
		t.Skip("no sh on this machine")
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/checksums.txt":
			fmt.Fprintf(w, "%s  %s\n", sum, asset)
		case "/" + asset:
			fmt.Fprint(w, shStandIn)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(server.Close)
	stub := t.TempDir()
	uname := fmt.Sprintf("#!/bin/sh\nif [ \"$1\" = -s ]; then echo %s; else echo %s; fi\n", system, machine)
	if err := os.WriteFile(filepath.Join(stub, "uname"), []byte(uname), 0o755); err != nil {
		t.Fatal(err)
	}
	return shInstall{t: t, sh: sh, home: t.TempDir(), stub: stub, url: server.URL}
}

func (i shInstall) run() (string, error) {
	command := exec.Command(i.sh, "../public/install.sh")
	command.Env = append(os.Environ(),
		"PATH="+i.stub+string(os.PathListSeparator)+os.Getenv("PATH"),
		"HOME="+filepath.ToSlash(i.home),
		"SHELL=/bin/zsh",
		"TRK_INSTALL_DIR=",
		"TRK_INSTALL_BASE_URL="+i.url)
	out, err := command.CombinedOutput()
	return string(out), err
}

func (i shInstall) read(name string) string {
	data, _ := os.ReadFile(filepath.Join(i.home, filepath.FromSlash(name)))
	return string(data)
}

func TestShellInstaller(t *testing.T) {
	sum := fmt.Sprintf("%x", sha256.Sum256([]byte(shStandIn)))
	for machine, asset := range map[string]string{"arm64": "trk_darwin_arm64", "x86_64": "trk_darwin_amd64"} {
		t.Run(machine, func(t *testing.T) {
			install := newSHInstall(t, "Darwin", machine, asset, sum)
			// The second run is an upgrade: it must not add to PATH again.
			for range 2 {
				out, err := install.run()
				if err != nil || !strings.Contains(out, "Installed trk 9.9.9") {
					t.Fatalf("%v\n%s", err, out)
				}
			}
			if got := install.read(".local/bin/trk"); got != shStandIn {
				t.Errorf("installed %q", got)
			}
			if got := strings.Count(install.read(".zshrc"), "export PATH="); got != 1 {
				t.Errorf(".zshrc changes PATH %d times", got)
			}
		})
	}
}

func TestShellInstallerRefuses(t *testing.T) {
	cases := []struct{ name, system, machine, sum, want string }{
		{"a changed download", "Darwin", "arm64", strings.Repeat("0", 64), "does not match its checksum"},
		{"Linux", "Linux", "x86_64", "x", "only macOS"},
		{"an unknown processor", "Darwin", "ppc", "x", "no build"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			install := newSHInstall(t, c.system, c.machine, "trk_darwin_arm64", c.sum)
			out, err := install.run()
			if err == nil || !strings.Contains(out, c.want) {
				t.Errorf("want %q, got %v\n%s", c.want, err, out)
			}
			if install.read(".local/bin/trk") != "" {
				t.Error("something was installed")
			}
		})
	}
}
