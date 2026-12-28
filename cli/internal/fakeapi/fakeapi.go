// Package fakeapi is a small stand-in for the web server in Go tests.
package fakeapi

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
)

// Token is the one token the server accepts.
const Token = "trk_fake"

// Request is one call the server received.
type Request struct {
	Method, Path string
	Query        url.Values
	Body         map[string]any
}

type failure struct {
	status  int
	message string
}

// Server has group 3 "Web" (Ana the caller and Ben; labels 7 Bug and 8 Docs;
// issue 12) and group 4 "Mobile".
type Server struct {
	*httptest.Server
	mu       sync.Mutex
	requests []Request
	failures map[string]failure
	// Groups is the answer to GET /api/groups. HasOlder marks the activity.
	Groups   string
	Title    string
	HasOlder bool
}

const (
	ana = `{"id":"u1","name":"Ana","email":"ana@test.dev"}`
	ben = `{"id":"u2","name":"Ben","email":"ben@test.dev"}`
)

// New starts the server and stops it with the test.
func New(t *testing.T) *Server {
	s := &Server{
		failures: map[string]failure{},
		Groups:   `[{"id":3,"name":"Web"},{"id":4,"name":"Mobile"}]`,
		Title:    "Login button is broken",
	}
	s.Server = httptest.NewServer(http.HandlerFunc(s.handle))
	t.Cleanup(s.Close)
	return s
}

// Requests returns the calls so far.
func (s *Server) Requests() []Request {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]Request(nil), s.requests...)
}

// Fail makes every later call of this route answer with the error.
func (s *Server) Fail(method, path string, status int, message string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.failures[method+" "+path] = failure{status, message}
}

func (s *Server) issue() string {
	title, _ := json.Marshal(s.Title)
	return `{"id":12,"groupId":3,"title":` + string(title) + `,"description":"Steps to reproduce",` +
		`"status":"OPEN","priority":"MEDIUM","dueDate":"2026-12-30",` +
		`"labels":[{"id":7,"name":"Bug","color":"red"}],"author":` + ana + `,"assignee":` + ben + `,` +
		`"createdAt":"2026-12-01T10:00:00.000Z","updatedAt":"2026-12-02T10:00:00.000Z"}`
}

func (s *Server) handle(w http.ResponseWriter, r *http.Request) {
	data, _ := io.ReadAll(r.Body)
	var body map[string]any
	json.Unmarshal(data, &body)

	s.mu.Lock()
	defer s.mu.Unlock()
	s.requests = append(s.requests, Request{r.Method, r.URL.Path, r.URL.Query(), body})

	reply := func(status int, text string) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		io.WriteString(w, text)
	}
	fail := func(status int, message string) {
		text, _ := json.Marshal(map[string]string{"error": message})
		reply(status, string(text))
	}
	if r.Header.Get("Authorization") != "Bearer "+Token {
		fail(401, "Invalid or expired token")
		return
	}
	route := r.Method + " " + r.URL.Path
	if f, ok := s.failures[route]; ok {
		fail(f.status, f.message)
		return
	}
	row := `{"issue":{"id":12,"groupId":3,"title":"Saved","description":"x","status":"OPEN",` +
		`"priority":"MEDIUM","dueDate":"2026-12-30T00:00:00.000Z"}}`
	switch {
	case route == "GET /api/me":
		reply(200, `{"user":`+ana+`,"expiresAt":"2027-03-01T00:00:00.000Z"}`)
	case route == "GET /api/groups":
		reply(200, `{"groups":`+s.Groups+`}`)
	case route == "GET /api/groups/3/members":
		reply(200, `{"members":[`+strings.TrimSuffix(ana, "}")+`,"role":"OWNER"},`+
			strings.TrimSuffix(ben, "}")+`,"role":"MEMBER"}]}`)
	case route == "GET /api/groups/3/labels":
		reply(200, `{"labels":[{"id":7,"name":"Bug","color":"red"},{"id":8,"name":"Docs","color":"blue"}]}`)
	case route == "GET /api/issue":
		reply(200, `{"issues":[`+s.issue()+`],"total":1,"page":1,"limit":20}`)
	case route == "GET /api/issue/12":
		reply(200, `{"issue":`+s.issue()+`}`)
	case route == "GET /api/issue/12/activity":
		older := "false"
		if s.HasOlder {
			older = "true"
		}
		reply(200, `{"items":[`+
			`{"type":"change","id":1,"actor":{"id":"u1","name":"Ana"},"field":"STATUS","oldValue":"OPEN","newValue":"CLOSED","createdAt":"2026-12-02T09:00:00.000Z"},`+
			`{"type":"comment","id":5,"author":{"id":"u2","name":"Ben"},"body":"I can see it","mentionNames":{},"createdAt":"2026-12-02T10:00:00.000Z",`+
			`"replies":[{"type":"comment","id":6,"author":{"id":"u1","name":"Ana"},"body":"Fixing it","mentionNames":{},"createdAt":"2026-12-02T11:00:00.000Z"}]}`+
			`],"hasOlder":`+older+`}`)
	case route == "POST /api/issue":
		reply(201, row)
	case route == "PATCH /api/issue/12":
		reply(200, row)
	case route == "POST /api/issue/12/comments":
		reply(201, `{"comment":{"id":9,"issueId":12,"body":"ok"}}`)
	default:
		fail(404, "Not found")
	}
}
