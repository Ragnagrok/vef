package dom

import (
	"math/rand"
	"testing"
)

// The longest, against trying them all.
func TestStay(t *testing.T) {
	for range 2000 {
		was := []Int{}
		for _, w := range rand.Perm(rand.Intn(9)) {
			was = append(was, Int(w))
		}
		for k := range was {
			if rand.Intn(4) == 0 {
				was[k] = -1
			}
		}
		last, count := Int(-1), 0
		for k, s := range stay(was) {
			if s {
				if was[k] <= last {
					t.Fatalf("%v: the ones that stay are not in order", was)
				}
				last = was[k]
				count++
			}
		}
		best := 0
		for set := range 1 << len(was) {
			last, n := Int(-1), 0
			for k, w := range was {
				if set>>k&1 == 1 {
					if w <= last {
						n = -1
						break
					}
					last = w
					n++
				}
			}
			best = max(best, n)
		}
		if count != best {
			t.Fatalf("%v: %d stay, and %d could", was, count, best)
		}
	}
}
