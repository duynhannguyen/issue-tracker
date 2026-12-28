// Package config reads and writes the trk settings file.
package config

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

// DefaultURL is the web app that trk talks to unless told otherwise.
const DefaultURL = "https://issue-tracker-rose.vercel.app"

// File is what `trk login` and `trk use` save.
type File struct {
	URL          string `json:"url,omitempty"`
	Token        string `json:"token,omitempty"`
	DefaultGroup string `json:"defaultGroup,omitempty"`
}

// Settings is what one run uses.
type Settings struct {
	URL, Token, Group string
}

// NormalizeURL returns scheme://host[:port]. Plain HTTP is only for this machine,
// because the token travels with every request.
func NormalizeURL(raw string) (string, error) {
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" ||
		(u.Path != "" && u.Path != "/") {
		return "", fmt.Errorf("%q is not a server address, such as %s", raw, DefaultURL)
	}
	local := u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1"
	if u.Scheme != "https" && !(u.Scheme == "http" && local) {
		return "", fmt.Errorf("%q must start with https://", raw)
	}
	return u.Scheme + "://" + strings.ToLower(u.Host), nil
}

// Load reads the file. A file that does not exist is an empty one.
func Load(path string) (File, error) {
	var f File
	data, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return f, nil
	}
	if err != nil {
		return f, err
	}
	if err := json.Unmarshal(data, &f); err != nil {
		return File{}, fmt.Errorf("%s is not valid: %w", path, err)
	}
	return f, nil
}

// Save replaces the file in one step, so a stop in the middle loses nothing.
func (f File) Save(path string) error {
	data, err := json.MarshalIndent(f, "", "  ")
	if err != nil {
		return err
	}
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	// CreateTemp makes the file with mode 0600.
	temp, err := os.CreateTemp(dir, "config-*.json")
	if err != nil {
		return err
	}
	defer os.Remove(temp.Name())
	_, err = temp.Write(data)
	if closeErr := temp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	return os.Rename(temp.Name(), path)
}

// Resolve applies the environment on top of the file.
func Resolve(f File, getenv func(string) string) (Settings, error) {
	saved := f.URL
	if saved == "" {
		saved = DefaultURL
	}
	saved, err := NormalizeURL(saved)
	if err != nil {
		return Settings{}, err
	}
	s := Settings{URL: saved, Token: f.Token, Group: f.DefaultGroup}
	if raw := getenv("TRK_URL"); raw != "" {
		if s.URL, err = NormalizeURL(raw); err != nil {
			return Settings{}, err
		}
		// A saved token and group belong to the server they were saved for.
		if s.URL != saved {
			s.Token, s.Group = "", ""
		}
	}
	if token := getenv("TRK_TOKEN"); token != "" {
		s.Token = strings.TrimSpace(token)
	}
	if group := getenv("TRK_GROUP"); group != "" {
		s.Group = group
	}
	return s, nil
}
