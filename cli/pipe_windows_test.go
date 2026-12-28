package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"

	"github.com/duynhannguyen/issue-tracker/cli/internal/fakeapi"
)

// Windows PowerShell 5.1 pipes ASCII unless told otherwise, and trk cannot tell.
// This checks the recipe that the README gives.
func TestPowerShellPipeRecipe(t *testing.T) {
	dir := t.TempDir()
	binary := filepath.Join(dir, "trk.exe")
	if out, err := exec.Command("go", "build", "-o", binary, ".").CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
	for _, shell := range []string{"powershell", "pwsh"} {
		t.Run(shell, func(t *testing.T) {
			if _, err := exec.LookPath(shell); err != nil {
				t.Skip(shell, "is not installed")
			}
			server := fakeapi.New(t)
			// The letters are built from codes, so this command line stays ASCII.
			script := `$OutputEncoding = [Text.UTF8Encoding]::new(); ` +
				`('S' + [char]0x1EED + 'a l' + [char]0x1ED7 + 'i') | & $env:TRK_EXE issue comment 12 --body -`
			command := exec.Command(shell, "-NoProfile", "-NonInteractive", "-Command", script)
			command.Env = append(os.Environ(), "PSModulePath=", "TRK_EXE="+binary, "APPDATA="+dir,
				"TRK_URL="+server.URL, "TRK_TOKEN="+fakeapi.Token)
			if out, err := command.CombinedOutput(); err != nil {
				t.Fatalf("%v: %s", err, out)
			}
			requests := server.Requests()
			if len(requests) != 1 {
				t.Fatalf("%+v", requests)
			}
			body, _ := requests[0].Body["body"].(string)
			if got := []rune(body); len(got) < 7 || string(got[:7]) != "Sửa lỗi" {
				t.Errorf("body: %q", body)
			}
		})
	}
}
