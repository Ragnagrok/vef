//go:build !tinygo && !hago_int64

package gl

// Int is Hago's Int, in what a Hago program gives and takes: Go's int,
// or int64 for TinyGo (int64.go).
type Int = int
