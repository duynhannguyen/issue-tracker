package mcpserver

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/duynhannguyen/issue-tracker/cli/internal/api"
	"github.com/duynhannguyen/issue-tracker/cli/internal/core"
	"github.com/duynhannguyen/issue-tracker/cli/internal/fakeapi"
)

var ctx = context.Background()

var toolNames = []string{"add_comment", "create_issue", "get_issue", "list_groups", "list_issues",
	"list_labels", "list_members", "update_issue"}

type fixture struct {
	server *fakeapi.Server
	token  string
	group  string
}

func connect(t *testing.T) (*fixture, *mcp.ClientSession) {
	f := &fixture{server: fakeapi.New(t), token: fakeapi.Token, group: "3"}
	server := New("test", func() (*core.Service, error) {
		return &core.Service{API: api.New(f.server.URL, f.token, "test"), DefaultGroup: f.group}, nil
	})
	serverSide, clientSide := mcp.NewInMemoryTransports()
	serverSession, err := server.Connect(ctx, serverSide, nil)
	if err != nil {
		t.Fatal(err)
	}
	session, err := mcp.NewClient(&mcp.Implementation{Name: "test"}, nil).Connect(ctx, clientSide, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { session.Close(); serverSession.Wait() })
	return f, session
}

func call(t *testing.T, s *mcp.ClientSession, name string, args map[string]any) (*mcp.CallToolResult, string) {
	res, err := s.CallTool(ctx, &mcp.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		t.Fatalf("%s: %v", name, err)
	}
	var text string
	for _, c := range res.Content {
		if tc, ok := c.(*mcp.TextContent); ok {
			text += tc.Text
		}
	}
	return res, text
}

func names(t *testing.T, s *mcp.ClientSession) []string {
	res, err := s.ListTools(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, tool := range res.Tools {
		out = append(out, tool.Name)
	}
	slices.Sort(out)
	return out
}

func TestTools(t *testing.T) {
	_, s := connect(t)

	if got := names(t, s); !slices.Equal(got, toolNames) {
		t.Fatalf("%v", got)
	}
	for name, c := range map[string]struct {
		args map[string]any
		want string
	}{
		"list_groups":  {nil, "Mobile"},
		"list_members": {nil, "ben@test.dev"},
		"list_labels":  {map[string]any{"group": "web"}, "Docs"},
		"list_issues":  {nil, `"total":1`},
		"get_issue":    {map[string]any{"id": 12}, "I can see it"},
		"create_issue": {map[string]any{"title": "T", "body": "B"}, "Saved"},
		"update_issue": {map[string]any{"id": 12, "status": "closed"}, "Saved"},
		"add_comment":  {map[string]any{"id": 12, "body": "hi"}, `"comment"`},
	} {
		res, text := call(t, s, name, c.args)
		structured, _ := json.Marshal(res.StructuredContent)
		if res.IsError || !strings.Contains(text, c.want) || !json.Valid(structured) || len(structured) < 3 {
			t.Errorf("%s: error=%v %s", name, res.IsError, text)
		}
	}
}

func TestErrors(t *testing.T) {
	f, s := connect(t)

	f.group = ""
	if res, text := call(t, s, "list_issues", nil); !res.IsError || !strings.Contains(text, "trk use") {
		t.Errorf("no group: %s", text)
	}
	f.group = "3"

	f.token = ""
	if res, text := call(t, s, "list_groups", nil); !res.IsError || !strings.Contains(text, "trk login") {
		t.Errorf("no token: %s", text)
	}
	// The config is read on each call, so a login works without a restart.
	f.token = fakeapi.Token
	if res, text := call(t, s, "list_groups", nil); res.IsError {
		t.Errorf("after login: %s", text)
	}

	f.server.Fail("PATCH", "/api/issue/12", 403, "You can't edit this issue")
	res, text := call(t, s, "update_issue", map[string]any{"id": 12, "title": "x"})
	if !res.IsError || !strings.Contains(text, "You can't edit this issue") {
		t.Errorf("refused: %s", text)
	}
	res, text = call(t, s, "create_issue", map[string]any{"title": "T", "body": "B", "assignee": "u2"})
	if !res.IsError || !strings.Contains(text, "#12") {
		t.Errorf("failed assign: %s", text)
	}
}

// A stray line on stdout would break the protocol.
func TestTheBinarySpeaksOnlyTheProtocol(t *testing.T) {
	dir := t.TempDir()
	binary := filepath.Join(dir, "trk.exe")
	if out, err := exec.Command("go", "build", "-o", binary, "../..").CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
	command := exec.Command(binary, "mcp")
	command.Env = append(os.Environ(), "APPDATA="+dir, "XDG_CONFIG_HOME="+dir, "HOME="+dir, "TRK_TOKEN=", "TRK_URL=")
	session, err := mcp.NewClient(&mcp.Implementation{Name: "test"}, nil).
		Connect(ctx, &mcp.CommandTransport{Command: command}, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer session.Close()

	if got := names(t, session); !slices.Equal(got, toolNames) {
		t.Fatalf("%v", got)
	}
}

func TestEmptyArgumentsAreRefused(t *testing.T) {
	f, s := connect(t)

	for name, args := range map[string]map[string]any{
		"list_issues":  {"status": ""},
		"list_members": {"group": ""},
		"create_issue": {"title": "T", "body": "B", "assignee": ""},
		"update_issue": {"id": 12, "due": ""},
	} {
		if res, text := call(t, s, name, args); !res.IsError || !strings.Contains(text, "empty") {
			t.Errorf("%s: %s", name, text)
		}
	}
	if n := len(f.server.Requests()); n != 0 {
		t.Errorf("%d requests were sent", n)
	}
}
