package api

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

var ctx = context.Background()

func serve(t *testing.T, h http.HandlerFunc) *httptest.Server {
	s := httptest.NewServer(h)
	t.Cleanup(s.Close)
	return s
}

func TestSendsTheTokenAndVersion(t *testing.T) {
	s := serve(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer trk_x" || r.Header.Get("User-Agent") != "trk/1.2" {
			t.Errorf("headers: %v", r.Header)
		}
		w.Write([]byte(`{"groups":[{"id":3,"name":"Web"}]}`))
	})

	groups, raw, err := New(s.URL, "trk_x", "1.2").Groups(ctx)

	if err != nil || len(groups) != 1 || groups[0].Name != "Web" || !strings.Contains(string(raw), "Web") {
		t.Fatalf("%v %s %v", groups, raw, err)
	}
}

func TestServerErrorKeepsStatusAndMessage(t *testing.T) {
	s := serve(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(404)
		w.Write([]byte(`{"error":"Not found"}`))
	})

	_, _, err := New(s.URL, "trk_x", "dev").Issue(ctx, 1)

	var apiErr *Error
	if !errors.As(err, &apiErr) || apiErr.Status != 404 || apiErr.Message != "Not found" {
		t.Fatalf("got %#v", err)
	}
}

func TestNoTokenSendsNothing(t *testing.T) {
	s := serve(t, func(w http.ResponseWriter, r *http.Request) { t.Error("a request was sent") })

	_, _, err := New(s.URL, "", "dev").Groups(ctx)

	var apiErr *Error
	if !errors.As(err, &apiErr) || apiErr.Status != 401 || !strings.Contains(apiErr.Message, "trk login") {
		t.Fatalf("got %v", err)
	}
}

func TestRedirectIsNotFollowed(t *testing.T) {
	other := serve(t, func(w http.ResponseWriter, r *http.Request) { t.Error("the redirect was followed") })
	s := serve(t, func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, other.URL+"/x", http.StatusFound)
	})

	_, _, err := New(s.URL, "trk_secret", "dev").Groups(ctx)

	if err == nil || !strings.Contains(err.Error(), strings.TrimPrefix(other.URL, "http://")) {
		t.Fatalf("got %v", err)
	}
}

func TestLostAnswers(t *testing.T) {
	calls := 0
	s := serve(t, func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.WriteHeader(502)
		w.Write([]byte("<html>bad gateway</html>"))
	})
	client := New(s.URL, "trk_secret", "dev")

	_, _, readErr := client.Groups(ctx)
	calls = 0
	_, _, writeErr := client.CreateIssue(ctx, map[string]any{"title": "x"})

	if readErr == nil || !strings.Contains(readErr.Error(), "The server answered 502") ||
		strings.Contains(readErr.Error(), maybeSaved) {
		t.Errorf("read: %v", readErr)
	}
	if writeErr == nil || !strings.Contains(writeErr.Error(), maybeSaved) {
		t.Errorf("write: %v", writeErr)
	}
	if calls != 1 {
		t.Errorf("a failed write was sent %d times", calls)
	}
}

func TestTimeoutOnAWrite(t *testing.T) {
	release := make(chan struct{})
	s := serve(t, func(w http.ResponseWriter, r *http.Request) { <-release })
	defer close(release)
	client := New(s.URL, "trk_secret", "dev")
	client.HTTP.Timeout = 50 * time.Millisecond

	_, _, err := client.AddComment(ctx, 1, "hi")

	if err == nil || !strings.Contains(err.Error(), maybeSaved) || strings.Contains(err.Error(), "trk_secret") {
		t.Fatalf("got %v", err)
	}
}

func TestRefusedConnectionSavedNothing(t *testing.T) {
	s := httptest.NewServer(http.NotFoundHandler())
	s.Close()

	_, _, err := New(s.URL, "trk_secret", "dev").AddComment(ctx, 1, "hi")

	if err == nil || strings.Contains(err.Error(), maybeSaved) {
		t.Fatalf("got %v", err)
	}
}

func TestAJSON500OnAWriteMayHaveSaved(t *testing.T) {
	s := serve(t, func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(500)
		w.Write([]byte(`{"error":"Something went wrong"}`))
	})
	client := New(s.URL, "trk_x", "dev")

	_, _, writeErr := client.CreateIssue(ctx, map[string]any{"title": "x"})
	_, _, readErr := client.Groups(ctx)

	if writeErr == nil || !strings.Contains(writeErr.Error(), "Something went wrong") ||
		!strings.Contains(writeErr.Error(), maybeSaved) {
		t.Errorf("write: %v", writeErr)
	}
	if readErr == nil || strings.Contains(readErr.Error(), maybeSaved) {
		t.Errorf("read: %v", readErr)
	}
}
