package main

import (
	"bytes"
	"crypto/sha256"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const installScript = "../public/install.ps1"

// A small program stands in for trk, so that the script can run what it installed.
const standIn = `package main

import (
	"fmt"
	"os"
	"time"
)

var version = "0"

func main() {
	if len(os.Args) > 1 && os.Args[1] == "sleep" {
		time.Sleep(time.Minute)
	}
	fmt.Println("trk " + version)
}
`

func buildStandIn(t *testing.T, dir, version string) []byte {
	source := filepath.Join(dir, "main.go")
	if err := os.WriteFile(source, []byte(standIn), 0o600); err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(dir, version+".exe")
	command := exec.Command("go", "build", "-ldflags", "-X main.version="+version, "-o", out, source)
	if text, err := command.CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, text)
	}
	data, err := os.ReadFile(out)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

type release struct {
	asset []byte
	// checksum replaces the real one, and missing answers 404.
	checksum string
	missing  bool
}

func (r *release) ServeHTTP(w http.ResponseWriter, req *http.Request) {
	if r.missing {
		http.NotFound(w, req)
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	if strings.HasSuffix(req.URL.Path, "/checksums.txt") {
		sum := r.checksum
		if sum == "" {
			sum = fmt.Sprintf("%x", sha256.Sum256(r.asset))
		}
		fmt.Fprintf(w, "%s  trk_windows_amd64.exe\n%s  trk_windows_arm64.exe\n", sum, sum)
		return
	}
	w.Write(r.asset)
}

func TestInstaller(t *testing.T) {
	builds := t.TempDir()
	v1 := buildStandIn(t, builds, "1.0.0")
	v2 := buildStandIn(t, builds, "2.0.0")

	for _, shell := range []string{"powershell", "pwsh"} {
		t.Run(shell, func(t *testing.T) {
			if _, err := exec.LookPath(shell); err != nil {
				t.Skip(shell, "is not installed")
			}
			serving := &release{asset: v1}
			server := httptest.NewServer(serving)
			defer server.Close()

			// A scratch key: the test must never touch the real user PATH.
			name := fmt.Sprintf("trk-install-test-%d-%s", os.Getpid(), shell)
			key := `HKCU\Software\` + name
			t.Cleanup(func() { exec.Command("reg", "delete", key, "/f").Run() })
			reg := func(args ...string) string {
				out, err := exec.Command("reg", args...).CombinedOutput()
				if err != nil {
					t.Fatalf("reg %v: %s", args, out)
				}
				return string(out)
			}
			reg("add", key, "/v", "Path", "/t", "REG_EXPAND_SZ", "/d", `%USERPROFILE%\bin`, "/f")

			dir := filepath.Join(t.TempDir(), "Programs", "trk")
			exe := filepath.Join(dir, "trk.exe")
			install := func() (string, error) {
				command := exec.Command(shell, "-NoProfile", "-NonInteractive", "-Command",
					"Get-Content -Raw $env:TRK_TEST_SCRIPT | Invoke-Expression")
				script, _ := filepath.Abs(installScript)
				command.Env = append(os.Environ(),
					// One PowerShell must not hand its modules to the other.
					"PSModulePath=",
					"TRK_TEST_SCRIPT="+script,
					"TRK_INSTALL_BASE_URL="+server.URL,
					"TRK_INSTALL_DIR="+dir,
					`TRK_INSTALL_ENV_KEY=HKCU:\Software\`+name)
				out, err := command.CombinedOutput()
				return string(out), err
			}
			installed := func() []byte {
				data, err := os.ReadFile(exe)
				if err != nil {
					t.Fatal(err)
				}
				return data
			}

			out, err := install()
			if err != nil || !bytes.Equal(installed(), v1) {
				t.Fatalf("fresh install: %v %s", err, out)
			}
			if !strings.Contains(out, "trk 1.0.0") || !strings.Contains(out, "trk login") {
				t.Errorf("output: %s", out)
			}

			serving.asset = v2
			if out, err := install(); err != nil || !bytes.Equal(installed(), v2) {
				t.Fatalf("upgrade: %v %s", err, out)
			}
			path := reg("query", key, "/v", "Path")
			if !strings.Contains(path, "REG_EXPAND_SZ") || !strings.Contains(path, `%USERPROFILE%\bin`) ||
				strings.Count(path, dir) != 1 {
				t.Errorf("Path: %s", path)
			}

			serving.asset, serving.checksum = v1, strings.Repeat("0", 64)
			if out, err := install(); err == nil || !bytes.Equal(installed(), v2) {
				t.Errorf("a wrong checksum must change nothing: %v %s", err, out)
			}
			serving.checksum = ""

			serving.missing = true
			if out, err := install(); err == nil || !strings.Contains(out, "No trk release has been published yet") {
				t.Errorf("no release: %v %s", err, out)
			}
			serving.missing = false

			running := exec.Command(exe, "sleep")
			if err := running.Start(); err != nil {
				t.Fatal(err)
			}
			defer func() {
				running.Process.Kill()
				running.Wait()
				// Windows frees the file a moment after the process ends.
				time.Sleep(200 * time.Millisecond)
			}()
			if out, err := install(); err != nil || !bytes.Equal(installed(), v1) {
				t.Errorf("upgrade while trk runs: %v %s", err, out)
			}
		})
	}
}

// PowerShell 5.1 reads a download without a charset as Latin-1.
func TestInstallerScriptIsASCII(t *testing.T) {
	data, err := os.ReadFile(installScript)
	if err != nil {
		t.Fatal(err)
	}
	for i, b := range data {
		if b > 127 {
			t.Fatalf("byte %d is not ASCII", i)
		}
	}
}
