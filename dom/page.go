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

const Top Node = 0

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
	opPaint
)

// Page is one that a program shows: the browser's, where the program is too
// (browser.go), or one of a server's, whose browser is somewhere else
// (live.go). What either can do besides is in its own file.
type Page struct {
	ops   []int32
	text  strings.Builder
	nodes Node
	// the names of elements, attributes and styles: the browser is told each once
	names map[string]int32
	place
}

func newPage() *Page { return &Page{nodes: 1, names: map[string]int32{}} }

func (p *Page) newNode() Node {
	n := p.nodes
	p.nodes++
	return n
}

// put writes the text down, and gives its length as JavaScript counts it.
func (p *Page) put(s string) int32 {
	if !utf8.ValidString(s) {
		s = strings.ToValidUTF8(s, "\uFFFD")
	}
	p.text.WriteString(s)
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

func (p *Page) name(s string) int32 {
	i, ok := p.names[s]
	if !ok {
		i = int32(len(p.names))
		p.names[s] = i
		p.ops = append(p.ops, opName, p.put(s))
	}
	return i
}

func (p *Page) Text(s string) Node {
	n := p.newNode()
	p.ops = append(p.ops, opText, int32(n), p.put(s))
	return n
}

func (p *Page) Element(svg bool, tag string) Node {
	t, n, space := p.name(tag), p.newNode(), int32(0)
	if svg {
		space = 1
	}
	p.ops = append(p.ops, opElement, int32(n), t, space)
	return n
}

func (p *Page) SetAttribute(n Node, k, v string) {
	if k != "" {
		i := p.name(k)
		p.ops = append(p.ops, opSetAttribute, int32(n), i, p.put(v))
	}
}

func (p *Page) RemoveAttribute(n Node, k string) {
	i := p.name(k)
	p.ops = append(p.ops, opRemoveAttribute, int32(n), i)
}

func (p *Page) SetStyle(n Node, k, v string) {
	i := p.name(k)
	p.ops = append(p.ops, opSetStyle, int32(n), i, p.put(v))
}

func (p *Page) RemoveStyle(n Node, k string) {
	i := p.name(k)
	p.ops = append(p.ops, opRemoveStyle, int32(n), i)
}

func (p *Page) SetValue(n Node, s string) { p.ops = append(p.ops, opSetValue, int32(n), p.put(s)) }
func (p *Page) SetText(n Node, s string)  { p.ops = append(p.ops, opSetText, int32(n), p.put(s)) }

func (p *Page) SetChecked(n Node, on bool) {
	v := int32(0)
	if on {
		v = 1
	}
	p.ops = append(p.ops, opSetChecked, int32(n), v)
}

func (p *Page) Append(n, child Node)      { p.ops = append(p.ops, opAppend, int32(n), int32(child)) }
func (p *Page) Keep(n Node, count Int)    { p.ops = append(p.ops, opKeep, int32(n), int32(count)) }
func (p *Page) Replace(n, with Node)      { p.ops = append(p.ops, opReplace, int32(n), int32(with)) }
func (p *Page) removeChild(n Node, i Int) { p.ops = append(p.ops, opRemoveChild, int32(n), int32(i)) }

func (p *Page) Child(n Node, i Int) Node {
	c := p.newNode()
	p.ops = append(p.ops, opChild, int32(c), int32(n), int32(i))
	return c
}

// Arrange puts children in n, from its child i on, where count of its children
// were. was says which child each one is now, or -1 for a new one. Those that
// are already in order stay, as many as can be, since moving an element stops
// its animation and takes the focus from a field.
func (p *Page) Arrange(n Node, i, count Int, was []Int, children []Node) {
	after := p.Child(n, i+count) // or nothing, at the end
	kept := make([]bool, count)
	for _, w := range was {
		if w >= 0 {
			kept[w-i] = true
		}
	}
	for k := count - 1; k >= 0; k-- {
		if !kept[k] {
			p.removeChild(n, i+k)
		}
	}
	stays := stay(was)
	for k := len(children) - 1; k >= 0; k-- {
		if !stays[k] {
			p.ops = append(p.ops, opInsert, int32(n), int32(children[k]), int32(after))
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
