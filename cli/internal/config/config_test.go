package config

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestNormalizeURL(t *testing.T) {
	good := map[string]string{
		"https://X.dev/":        "https://x.dev",
		"http://localhost:3000": "http://localhost:3000",
		"http://127.0.0.1:3000": "http://127.0.0.1:3000",
	}
	for raw, want := range good {
		got, err := NormalizeURL(raw)
		if err != nil || got != want {
			t.Errorf("NormalizeURL(%q) = %q, %v; want %q", raw, got, err, want)
		}
	}
	for _, raw := range []string{
		"http://x.dev", "http://localhost.evil.dev", "ftp://x.dev",
		"https://u:p@x.dev", "https://x.dev/app", "x.dev", "",
		"https://x.dev?a=1",
	} {
		if got, err := NormalizeURL(raw); err == nil {
			t.Errorf("NormalizeURL(%q) = %q, want an error", raw, got)
		}
	}
}

func TestResolve(t *testing.T) {
	saved := File{URL: "https://a.dev", Token: "trk_saved", DefaultGroup: "3"}
	cases := []struct {
		name string
		file File
		env  map[string]string
		want Settings
	}{
		{"empty", File{}, nil, Settings{URL: DefaultURL}},
		{"saved", saved, nil, Settings{"https://a.dev", "trk_saved", "3"}},
		{"env wins", saved, map[string]string{"TRK_TOKEN": "trk_env", "TRK_GROUP": "9"},
			Settings{"https://a.dev", "trk_env", "9"}},
		{"other url drops the saved token and group", saved,
			map[string]string{"TRK_URL": "https://b.dev"}, Settings{URL: "https://b.dev"}},
		{"same url with a slash keeps them", saved,
			map[string]string{"TRK_URL": "https://A.dev/"}, Settings{"https://a.dev", "trk_saved", "3"}},
		{"other url with its own token", saved,
			map[string]string{"TRK_URL": "https://b.dev", "TRK_TOKEN": "trk_env"},
			Settings{URL: "https://b.dev", Token: "trk_env"}},
		{"token saved for the default url", File{Token: "trk_saved"},
			map[string]string{"TRK_URL": DefaultURL}, Settings{URL: DefaultURL, Token: "trk_saved"}},
	}
	for _, c := range cases {
		got, err := Resolve(c.file, func(k string) string { return c.env[k] })
		if err != nil || got != c.want {
			t.Errorf("%s: got %+v, %v; want %+v", c.name, got, err, c.want)
		}
	}
	_, err := Resolve(File{}, func(k string) string {
		return map[string]string{"TRK_URL": "http://x.dev"}[k]
	})
	if err == nil {
		t.Error("plain http to another host must be refused")
	}
}

func TestSaveAndLoad(t *testing.T) {
	path := filepath.Join(t.TempDir(), "trk", "config.json")
	if got, err := Load(path); err != nil || got != (File{}) {
		t.Fatalf("a missing file: %+v, %v", got, err)
	}
	want := File{URL: "https://a.dev", Token: "trk_x", DefaultGroup: "3"}
	for range 2 {
		if err := want.Save(path); err != nil {
			t.Fatal(err)
		}
	}
	if got, err := Load(path); err != nil || got != want {
		t.Fatalf("got %+v, %v", got, err)
	}
	if err := os.WriteFile(path, []byte("{"), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := Load(path); err == nil || !strings.Contains(err.Error(), path) {
		t.Fatalf("broken JSON must name the file, got %v", err)
	}
}
