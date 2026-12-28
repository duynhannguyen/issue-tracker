package cmd

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/duynhannguyen/issue-tracker/cli/internal/config"
	"github.com/duynhannguyen/issue-tracker/cli/internal/fakeapi"
)

type cli struct {
	t      *testing.T
	server *fakeapi.Server
	config string
	env    map[string]string
	stdin  string
}

// newCLI is signed in to the fake server, with group 3 as the default.
func newCLI(t *testing.T) *cli {
	c := &cli{t: t, server: fakeapi.New(t), config: filepath.Join(t.TempDir(), "config.json"),
		env: map[string]string{}}
	c.save(config.File{URL: c.server.URL, Token: fakeapi.Token, DefaultGroup: "3"})
	return c
}

func (c *cli) save(f config.File) {
	if err := f.Save(c.config); err != nil {
		c.t.Fatal(err)
	}
}

func (c *cli) file() config.File {
	f, err := config.Load(c.config)
	if err != nil {
		c.t.Fatal(err)
	}
	return f
}

func (c *cli) run(args ...string) (code int, stdout, stderr string) {
	var out, errOut bytes.Buffer
	code = Run(context.Background(), args, Env{
		Stdin: strings.NewReader(c.stdin), Stdout: &out, Stderr: &errOut,
		Getenv: func(k string) string { return c.env[k] }, ConfigPath: c.config, Version: "test",
	})
	return code, out.String(), errOut.String()
}

func TestEveryCommand(t *testing.T) {
	cases := []struct {
		args string
		want string // part of the human output
	}{
		{"version", "trk test"},
		{"whoami", "ana@test.dev"},
		{"groups", "* "},
		{"use mobile", "Mobile"},
		{"members", "ben@test.dev"},
		{"labels", "Docs"},
		{"issue list", "Page 1, 1 of 1 issues"},
		{"issue view 12", "Steps to reproduce"},
		{"issue create --title T --body B", "Created issue #12"},
		{"issue edit 12 --status closed", "Updated issue #12"},
		{"issue comment 12 --body hi", "Commented on issue #12"},
		{"logout", "/settings/tokens"},
	}
	for _, k := range cases {
		for _, asJSON := range []bool{false, true} {
			c := newCLI(t)
			args := strings.Fields(k.args)
			if asJSON {
				args = append(args, "--json")
			}
			code, out, errOut := c.run(args...)
			if code != 0 || errOut != "" {
				t.Errorf("%s json=%v: code %d, stderr %q", k.args, asJSON, code, errOut)
			}
			if asJSON && !json.Valid([]byte(out)) {
				t.Errorf("%s: not JSON: %q", k.args, out)
			}
			if !asJSON && !strings.Contains(out, k.want) {
				t.Errorf("%s: %q lacks %q", k.args, out, k.want)
			}
		}
	}
}

func TestExitCodes(t *testing.T) {
	cases := []struct {
		code int
		args []string
	}{
		{2, []string{"issue", "list", "--nope"}},
		{2, []string{"nope"}},
		{2, []string{"issue"}},
		{2, []string{"issue", "nope"}},
		{2, []string{"issue", "create", "--body", "B"}},
		{2, []string{"issue", "create", "--title", "T"}},
		{2, []string{"issue", "create", "--title", "T", "--body", "B", "--body-file", "f"}},
		{2, []string{"issue", "comment", "12"}},
		{2, []string{"issue", "list", "--mine", "--assignee", "me"}},
		{2, []string{"issue", "edit", "12", "--due", "2026-12-30", "--no-due"}},
		{2, []string{"issue", "view", "abc"}},
		{2, []string{"issue", "view"}},
		{2, []string{"issue", "list", "--page", "0"}},
		{2, []string{"issue", "list", "--status", "done"}},
		{4, []string{"issue", "view", "99"}},
	}
	for _, k := range cases {
		code, _, errOut := newCLI(t).run(k.args...)
		if code != k.code || errOut == "" {
			t.Errorf("%v: code %d, want %d (%q)", k.args, code, k.code, errOut)
		}
	}

	for status, want := range map[int]int{400: 1, 401: 3, 403: 1, 404: 4, 500: 1} {
		c := newCLI(t)
		c.server.Fail("GET", "/api/groups", status, "Refused")
		if code, _, errOut := c.run("groups"); code != want || !strings.Contains(errOut, "Refused") {
			t.Errorf("status %d: code %d %q", status, code, errOut)
		}
	}

	c := newCLI(t)
	c.save(config.File{URL: c.server.URL})
	if code, _, errOut := c.run("whoami"); code != 3 || !strings.Contains(errOut, "trk login") {
		t.Errorf("no token: %d %q", code, errOut)
	}
}

func TestJSONFailures(t *testing.T) {
	for _, args := range [][]string{{"issue", "view", "99", "--json"}, {"groups", "--json", "--nope"}} {
		code, out, errOut := newCLI(t).run(args...)
		var answer struct{ Error string }
		if code == 0 || out != "" || json.Unmarshal([]byte(errOut), &answer) != nil || answer.Error == "" {
			t.Errorf("%v: %d %q %q", args, code, out, errOut)
		}
	}
}

func TestLogin(t *testing.T) {
	c := newCLI(t)
	c.save(config.File{})
	c.stdin = fakeapi.Token + "\r\n"

	code, out, errOut := c.run("login", "--url", c.server.URL)

	if code != 0 || c.file() != (config.File{URL: c.server.URL, Token: fakeapi.Token}) {
		t.Fatalf("%d %q %q %+v", code, out, errOut, c.file())
	}
	if strings.Contains(out+errOut, fakeapi.Token) {
		t.Error("the token was printed")
	}
}

func TestLoginThatFails(t *testing.T) {
	c := newCLI(t)
	before := c.file()

	c.stdin = "trk_wrong"
	if code, _, _ := c.run("login"); code != 3 || c.file() != before {
		t.Errorf("refused token: %d %+v", code, c.file())
	}
	sent := len(c.server.Requests())
	c.stdin = "hunter2"
	code, out, errOut := c.run("login")
	if code != 1 || len(c.server.Requests()) != sent || strings.Contains(out+errOut, "hunter2") {
		t.Errorf("not a token: %d %q %q", code, out, errOut)
	}
}

func TestLoginToAnotherServerDropsTheGroup(t *testing.T) {
	c := newCLI(t)
	other := fakeapi.New(t)
	c.stdin = fakeapi.Token

	if code, _, errOut := c.run("login", "--url", other.URL); code != 0 {
		t.Fatal(errOut)
	}
	if got := c.file(); got.URL != other.URL || got.DefaultGroup != "" {
		t.Errorf("%+v", got)
	}
}

func TestLogoutAndUse(t *testing.T) {
	c := newCLI(t)
	c.save(config.File{URL: c.server.URL, Token: fakeapi.Token})
	if code, _, errOut := c.run("use", "web"); code != 0 || c.file().DefaultGroup != "3" {
		t.Fatalf("use: %d %q %+v", code, errOut, c.file())
	}
	if code, _, errOut := c.run("issue", "list"); code != 0 {
		t.Fatal(errOut)
	}
	c.run("logout")
	if got := c.file(); got != (config.File{URL: c.server.URL}) {
		t.Errorf("logout: %+v", got)
	}

	c = newCLI(t)
	before := c.file()
	c.env["TRK_URL"] = fakeapi.New(t).URL
	c.env["TRK_TOKEN"] = fakeapi.Token
	if code, _, _ := c.run("use", "mobile"); code != 1 || c.file() != before {
		t.Errorf("use on another server: %d %+v", code, c.file())
	}
}

func TestCreateWhenTheAssignStepFails(t *testing.T) {
	c := newCLI(t)
	c.server.Fail("PATCH", "/api/issue/12", 403, "You can't assign this issue")

	code, out, errOut := c.run("issue", "create", "--title", "T", "--body", "B", "--assignee", "u2", "--json")

	if code != 1 || !strings.Contains(errOut, "#12") || !strings.Contains(out, `"id": 12`) {
		t.Errorf("%d %q %q", code, out, errOut)
	}
}

func TestView(t *testing.T) {
	c := newCLI(t)
	c.server.HasOlder = true

	_, out, _ := c.run("issue", "view", "12")

	for _, want := range []string{"#12 Login button is broken", "Bug", "ben@test.dev", "2026-12-30",
		"Ana changed status from OPEN to CLOSED", "I can see it", "    Fixing it", "Older entries are not shown"} {
		if !strings.Contains(out, want) {
			t.Errorf("%q lacks %q", out, want)
		}
	}
}

func TestEscapeCodesNeverReachTheTerminal(t *testing.T) {
	c := newCLI(t)
	c.server.Title = "\x1b]0;x\x07"

	for _, args := range [][]string{{"issue", "list"}, {"issue", "view", "12"}} {
		if _, out, _ := c.run(args...); strings.ContainsRune(out, 0x1b) {
			t.Errorf("%v: %q", args, out)
		}
	}
}

func TestBodySourcesAndEmptyValues(t *testing.T) {
	c := newCLI(t)
	file := filepath.Join(t.TempDir(), "body.md")
	os.WriteFile(file, []byte("\xef\xbb\xbfSửa lỗi"), 0o600)
	c.stdin = "from a pipe"

	c.run("issue", "comment", "12", "--body-file", file)
	c.run("issue", "comment", "12", "--body", "-")
	c.run("issue", "edit", "12", "--title", "")

	got := c.server.Requests()
	if len(got) != 3 || got[0].Body["body"] != "Sửa lỗi" || got[1].Body["body"] != "from a pipe" {
		t.Fatalf("%+v", got)
	}
	if title, ok := got[2].Body["title"]; !ok || title != "" {
		t.Errorf("empty title: %+v", got[2])
	}
}

// A script with an unset variable must not get an unfiltered list.
func TestAGivenButEmptyFlagIsRefused(t *testing.T) {
	cases := [][]string{
		{"members", "--group", ""},
		{"labels", "--group", ""},
	}
	for _, flag := range []string{"--group", "--status", "--priority", "--assignee", "--label", "--due", "--search"} {
		cases = append(cases, []string{"issue", "list", flag, ""})
	}
	for _, flag := range []string{"--group", "--priority", "--assignee", "--label", "--due"} {
		cases = append(cases, []string{"issue", "create", "--title", "T", "--body", "B", flag, ""})
	}
	for _, args := range cases {
		c := newCLI(t)
		code, _, errOut := c.run(args...)
		if code != 2 || len(c.server.Requests()) != 0 {
			t.Errorf("%q: code %d, %d requests, %q", args, code, len(c.server.Requests()), errOut)
		}
	}
}

func TestBodyHelpWarnsAboutPowerShell51(t *testing.T) {
	for _, command := range []string{"create", "edit", "comment"} {
		if _, out, _ := newCLI(t).run("issue", command, "--help"); !strings.Contains(out, "PowerShell 5.1") {
			t.Errorf("%s: %s", command, out)
		}
	}
}
