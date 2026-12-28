package cmd

import "testing"

func TestDecodeText(t *testing.T) {
	const want = "Sửa lỗi"
	utf16le := []byte{0xff, 0xfe}
	utf16be := []byte{0xfe, 0xff}
	for _, r := range want {
		utf16le = append(utf16le, byte(r), byte(r>>8))
		utf16be = append(utf16be, byte(r>>8), byte(r))
	}
	for name, data := range map[string][]byte{
		"utf8":    []byte(want),
		"bom":     append([]byte{0xef, 0xbb, 0xbf}, want...),
		"utf16le": utf16le,
		"utf16be": utf16be,
	} {
		if got, err := decodeText(data); err != nil || got != want {
			t.Errorf("%s: %q %v", name, got, err)
		}
	}
	for _, data := range [][]byte{{0xff, 0x41}, {0xff, 0xfe, 0x41}, {0xff, 0xfe, 0x00, 0xd8}} {
		if got, err := decodeText(data); err == nil || err.Error() != "the text is not valid UTF-8" {
			t.Errorf("% x: %q %v", data, got, err)
		}
	}
}

func TestClean(t *testing.T) {
	in := "a\x1b[31mb\x07\u009b\x7f\u202ec"
	if got := clean(in, false); got != "a[31mbc" {
		t.Errorf("got %q", got)
	}
	if got := clean("a\r\nb\tc", true); got != "a\nb\tc" {
		t.Errorf("multiline: %q", got)
	}
	if got := clean("a\nb\tc", false); got != "a b c" {
		t.Errorf("single line: %q", got)
	}
}
