package cmd

import (
	"bytes"
	"encoding/binary"
	"errors"
	"io"
	"os"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"
)

var errNotText = errors.New("the text is not valid UTF-8")

// decodeText reads what Windows tools write: UTF-8, with or without a mark, and
// the UTF-16 that PowerShell 5.1 writes with `>`.
func decodeText(data []byte) (string, error) {
	var order binary.ByteOrder
	switch {
	case bytes.HasPrefix(data, []byte{0xff, 0xfe}):
		order = binary.LittleEndian
	case bytes.HasPrefix(data, []byte{0xfe, 0xff}):
		order = binary.BigEndian
	default:
		data = bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf})
		if !utf8.Valid(data) {
			return "", errNotText
		}
		return string(data), nil
	}
	data = data[2:]
	if len(data)%2 != 0 {
		return "", errNotText
	}
	units := make([]uint16, len(data)/2)
	for i := range units {
		units[i] = order.Uint16(data[2*i:])
	}
	// Decode would turn half a pair into U+FFFD, which changes the text.
	for i := 0; i < len(units); i++ {
		if !utf16.IsSurrogate(rune(units[i])) {
			continue
		}
		if i+1 == len(units) || utf16.DecodeRune(rune(units[i]), rune(units[i+1])) == unicode.ReplacementChar {
			return "", errNotText
		}
		i++
	}
	return string(utf16.Decode(units)), nil
}

func readText(r io.Reader) (string, error) {
	data, err := io.ReadAll(r)
	if err != nil {
		return "", err
	}
	return decodeText(data)
}

// body reads the text of --body or --body-file. "-" means standard input.
func (a *app) body(text, file string, fromFile bool) (string, error) {
	switch {
	case fromFile:
		f, err := os.Open(file)
		if err != nil {
			return "", err
		}
		defer f.Close()
		return readText(f)
	case text == "-":
		return readText(a.env.Stdin)
	}
	return text, nil
}
