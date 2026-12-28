package core

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/duynhannguyen/issue-tracker/cli/internal/api"
	"github.com/duynhannguyen/issue-tracker/cli/internal/fakeapi"
)

var ctx = context.Background()

func service(t *testing.T) (*Service, *fakeapi.Server) {
	server := fakeapi.New(t)
	return &Service{API: api.New(server.URL, fakeapi.Token, "test")}, server
}

func TestResolveGroup(t *testing.T) {
	s, _ := service(t)
	for ref, want := range map[string]int{"3": 3, "web": 3, "WEB": 3, "Mobile": 4} {
		if g, err := s.ResolveGroup(ctx, ref); err != nil || g.ID != want {
			t.Errorf("%q: %v %v", ref, g, err)
		}
	}
	s.DefaultGroup = "4"
	if g, err := s.ResolveGroup(ctx, ""); err != nil || g.ID != 4 {
		t.Errorf("default: %v %v", g, err)
	}
	_, err := s.ResolveGroup(ctx, "nope")
	if err == nil || !strings.Contains(err.Error(), "Web (3)") || !strings.Contains(err.Error(), "Mobile (4)") {
		t.Errorf("unknown group: %v", err)
	}
	s.DefaultGroup = ""
	var usage *UsageError
	if _, err := s.ResolveGroup(ctx, ""); !errors.As(err, &usage) || !strings.Contains(err.Error(), "trk use") {
		t.Errorf("no default: %v", err)
	}
}

func TestNamesakesAndDigitNames(t *testing.T) {
	s, server := service(t)
	server.Groups = `[{"id":3,"name":"Web"},{"id":4,"name":"web"},{"id":5,"name":"3"}]`

	_, err := s.ResolveGroup(ctx, "Web")
	if err == nil || !strings.Contains(err.Error(), "(3)") || !strings.Contains(err.Error(), "(4)") {
		t.Errorf("two names: %v", err)
	}
	if g, err := s.ResolveGroup(ctx, "3"); err != nil || g.Name != "Web" {
		t.Errorf("an id wins over a name: %v %v", g, err)
	}
}

func TestResolveLabelAndAssignee(t *testing.T) {
	s, _ := service(t)
	if ids, err := s.labelIDs(ctx, 3, []string{"BUG", "8"}); err != nil || len(ids) != 2 || ids[0] != 7 || ids[1] != 8 {
		t.Errorf("labels: %v %v", ids, err)
	}
	for ref, want := range map[string]string{"me": "me", "none": "none", "BEN@test.dev": "u2", "u2": "u2"} {
		got, err := s.memberRef(ctx, 3, ref)
		if err != nil || got != want {
			t.Errorf("%q: %q %v", ref, got, err)
		}
	}
	_, err := s.memberRef(ctx, 3, "zoe")
	if err == nil || !strings.Contains(err.Error(), "ben@test.dev") {
		t.Errorf("unknown member: %v", err)
	}
}
