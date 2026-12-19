//go:build tinygo || hago_int64

package dom

// Int is Hago's Int: with TinyGo, whose int has 32 bits in WebAssembly,
// hago makes it int64 (HAGO_GO=tinygo), and so is this.
type Int = int64
