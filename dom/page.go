package dom

import (
	"sort"
	"strings"
	"unicode/utf8"
)

// The changes of a page are written down here, and the browser is told of them
// all at once: a call from WebAssembly to it takes longer than most of what
// there is to do. Each is a number that says which, and its arguments;
// editor.js reads them. What it is written with is kept for the next time.

// Node is an element or a text, by its number until the next Flush: 0 is the
// one where the program is shown.
type Node int32

const (
	opText int32 = iota
	opElement
	opSetAttribute
	opRemoveAttribute
	opSetStyle
	opRemoveStyle
	opSetValue
	opSetChecked
	opSetText
	opAppend
	opKeep
	opChild
	opReplace
	opRemoveChild
	opInsert
	opName
)

var (
	ops   []int32
	text  strings.Builder
	nodes Node = 1
	// the names of elements, attributes and styles: the browser is told each once
	names = map[string]int32{}
)

func newNode() Node {
	n := nodes
	nodes++
	return n
}

// put writes the text down, and gives its length as JavaScript counts it.
func put(s string) int32 {
	if !utf8.ValidString(s) {
		s = strings.ToValidUTF8(s, "\uFFFD")
	}
	text.WriteString(s)
	n := int32(len(s))
	for i := 0; i < len(s); i++ {
		switch c := s[i]; {
		case c < 0x80:
		case c < 0xC0: // not the first byte of a character
			n--
		case c >= 0xF0: // two units for a character of four bytes
			n++
		}
	}
	return n
}

func name(s string) int32 {
	i, ok := names[s]
	if !ok {
		i = int32(len(names))
		names[s] = i
		ops = append(ops, opName, put(s))
	}
	return i
}

func Text(s string) Node {
	n := newNode()
	ops = append(ops, opText, int32(n), put(s))
	return n
}

func Element(svg bool, tag string) Node {
	t, n, space := name(tag), newNode(), int32(0)
	if svg {
		space = 1
	}
	ops = append(ops, opElement, int32(n), t, space)
	return n
}

func SetAttribute(n Node, k, v string) {
	if k != "" {
		i := name(k)
		ops = append(ops, opSetAttribute, int32(n), i, put(v))
	}
}

func RemoveAttribute(n Node, k string) {
	i := name(k)
	ops = append(ops, opRemoveAttribute, int32(n), i)
}

func SetStyle(n Node, k, v string) {
	i := name(k)
	ops = append(ops, opSetStyle, int32(n), i, put(v))
}

func RemoveStyle(n Node, k string) {
	i := name(k)
	ops = append(ops, opRemoveStyle, int32(n), i)
}

func SetValue(n Node, s string) { ops = append(ops, opSetValue, int32(n), put(s)) }
func SetText(n Node, s string)  { ops = append(ops, opSetText, int32(n), put(s)) }

func SetChecked(n Node, on bool) {
	v := int32(0)
	if on {
		v = 1
	}
	ops = append(ops, opSetChecked, int32(n), v)
}

func Append(n, child Node)      { ops = append(ops, opAppend, int32(n), int32(child)) }
func Keep(n Node, count Int)    { ops = append(ops, opKeep, int32(n), int32(count)) }
func Replace(n, with Node)      { ops = append(ops, opReplace, int32(n), int32(with)) }
func removeChild(n Node, i Int) { ops = append(ops, opRemoveChild, int32(n), int32(i)) }

func Child(n Node, i Int) Node {
	c := newNode()
	ops = append(ops, opChild, int32(c), int32(n), int32(i))
	return c
}

// Arrange puts children in n, from its child i on, where count of its children
// were. was says which child each one is now, or -1 for a new one. Those that
// are already in order stay, as many as can be, since moving an element stops
// its animation and takes the focus from a field.
func Arrange(n Node, i, count Int, was []Int, children []Node) {
	after := Child(n, i+count) // or nothing, at the end
	kept := make([]bool, count)
	for _, w := range was {
		if w >= 0 {
			kept[w-i] = true
		}
	}
	for k := count - 1; k >= 0; k-- {
		if !kept[k] {
			removeChild(n, i+k)
		}
	}
	stays := stay(was)
	for k := len(children) - 1; k >= 0; k-- {
		if !stays[k] {
			ops = append(ops, opInsert, int32(n), int32(children[k]), int32(after))
		}
		after = children[k]
	}
}

// stay says which of these need not move for all to be in order: those of a
// longest run that only grows. -1 is one that was not there.
func stay(was []Int) []bool {
	stays := make([]bool, len(was))
	before := make([]int, len(was))
	var ends []int // where the run of each length that ends lowest ends
	for k, w := range was {
		if w < 0 {
			continue
		}
		n := sort.Search(len(ends), func(i int) bool { return was[ends[i]] >= w })
		before[k] = -1
		if n > 0 {
			before[k] = ends[n-1]
		}
		ends = append(ends[:n], append([]int{k}, ends[min(n+1, len(ends)):]...)...)
	}
	if len(ends) > 0 {
		for k := ends[len(ends)-1]; k >= 0; k = before[k] {
			stays[k] = true
		}
	}
	return stays
}
