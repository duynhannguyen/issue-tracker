package core

import (
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/duynhannguyen/issue-tracker/cli/internal/fakeapi"
)

func writes(server *fakeapi.Server) []fakeapi.Request {
	var out []fakeapi.Request
	for _, r := range server.Requests() {
		if r.Method != "GET" {
			out = append(out, r)
		}
	}
	return out
}

func TestListSendsTheServerWords(t *testing.T) {
	s, server := service(t)

	_, _, err := s.ListIssues(ctx, ListInput{Group: "web", Status: "in_progress", Priority: "high",
		Assignee: "none", Label: "bug", Due: "soon", Search: "x y"})
	if err != nil {
		t.Fatal(err)
	}
	requests := server.Requests()
	query := requests[len(requests)-1].Query
	for key, want := range map[string]string{"groupId": "3", "status": "IN_PROGRESS", "priority": "HIGH",
		"assignee": "unassigned", "label": "7", "due": "soon", "q": "x y"} {
		if query.Get(key) != want {
			t.Errorf("%s = %q, want %q", key, query.Get(key), want)
		}
	}

	if _, _, err := s.ListIssues(ctx, ListInput{Group: "3", Assignee: "me"}); err != nil {
		t.Fatal(err)
	}
	requests = server.Requests()
	if got := requests[len(requests)-1].Query.Get("assignee"); got != "me" {
		t.Errorf("assignee = %q", got)
	}
}

func TestBadStatusSendsNothing(t *testing.T) {
	s, server := service(t)
	var usage *UsageError

	_, _, err := s.ListIssues(ctx, ListInput{Group: "3", Status: "done"})

	if !errors.As(err, &usage) || len(server.Requests()) != 0 {
		t.Fatalf("%v, %d requests", err, len(server.Requests()))
	}
}

func TestCreate(t *testing.T) {
	for _, assignee := range []string{"", "none"} {
		s, server := service(t)
		_, _, err := s.CreateIssue(ctx, CreateInput{Group: "web", Title: "T", Body: "B",
			Assignee: assignee, Labels: []string{"bug", "Docs"}, Due: "2026-12-31"})
		if err != nil {
			t.Fatal(err)
		}
		got := writes(server)
		want := map[string]any{"groupId": 3.0, "title": "T", "description": "B", "priority": "MEDIUM",
			"labelIds": []any{7.0, 8.0}, "dueDate": "2026-12-31"}
		if len(got) != 1 || got[0].Method != "POST" || !reflect.DeepEqual(got[0].Body, want) {
			t.Fatalf("writes: %+v", got)
		}
	}

	s, server := service(t)
	if _, _, err := s.CreateIssue(ctx, CreateInput{Group: "3", Title: "T", Body: "B", Assignee: "ben@test.dev"}); err != nil {
		t.Fatal(err)
	}
	got := writes(server)
	if len(got) != 2 || got[1].Method != "PATCH" || got[1].Body["assignedToUserId"] != "u2" {
		t.Fatalf("writes: %+v", got)
	}
}

func TestCreateWithABadNameSendsNoWrite(t *testing.T) {
	for _, in := range []CreateInput{
		{Group: "3", Title: "T", Body: "B", Labels: []string{"nope"}},
		{Group: "3", Title: "T", Body: "B", Assignee: "zoe"},
		{Group: "3", Title: "T", Body: "B", Priority: "urgent"},
	} {
		s, server := service(t)
		if _, _, err := s.CreateIssue(ctx, in); err == nil || len(writes(server)) != 0 {
			t.Errorf("%+v: %v, %+v", in, err, writes(server))
		}
	}
}

func TestCreateWithAFailedAssignNamesTheIssue(t *testing.T) {
	s, server := service(t)
	server.Fail("PATCH", "/api/issue/12", 403, "You can't assign this issue")

	_, _, err := s.CreateIssue(ctx, CreateInput{Group: "3", Title: "T", Body: "B", Assignee: "ben@test.dev"})

	var partial *PartialCreateError
	if !errors.As(err, &partial) || partial.Issue.ID != 12 ||
		!strings.Contains(err.Error(), "#12") || !strings.Contains(err.Error(), "You can't assign this issue") {
		t.Fatalf("got %v", err)
	}
}

func ptr(s string) *string { return &s }

func TestEditSendsOnlyWhatWasGiven(t *testing.T) {
	cases := []struct {
		name string
		in   EditInput
		want map[string]any
		read bool
	}{
		{"status", EditInput{Status: ptr("closed")}, map[string]any{"status": "CLOSED"}, false},
		{"empty title", EditInput{Title: ptr("")}, map[string]any{"title": ""}, false},
		{"clear", EditInput{Assignee: ptr("none"), Due: ptr("none")},
			map[string]any{"assignedToUserId": nil, "dueDate": nil}, false},
		{"labels", EditInput{AddLabels: []string{"docs"}, RemoveLabels: []string{"bug"}},
			map[string]any{"labelIds": []any{8.0}}, true},
	}
	for _, c := range cases {
		s, server := service(t)
		if _, _, err := s.EditIssue(ctx, 12, c.in); err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
		got := writes(server)
		if len(got) != 1 || !reflect.DeepEqual(got[0].Body, c.want) {
			t.Errorf("%s: %+v", c.name, got)
		}
		if read := len(server.Requests()) > 1; read != c.read {
			t.Errorf("%s: read first = %v", c.name, read)
		}
	}
}

func TestEditThatMakesNoSense(t *testing.T) {
	for _, in := range []EditInput{
		{},
		{AddLabels: []string{"bug"}, RemoveLabels: []string{"7"}},
	} {
		s, server := service(t)
		var usage *UsageError
		if _, _, err := s.EditIssue(ctx, 12, in); !errors.As(err, &usage) || len(writes(server)) != 0 {
			t.Errorf("%+v: %v", in, err)
		}
	}
}
