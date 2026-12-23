// Makes the changes that page.go writes down. It is the body of a function of
// the element where the program is shown, and gives the one that is called.
const root = arguments[0], paint = arguments[1], names = [];
let nodes = [root];
// ack is the last thing a server heard of, if one sends these: a field that
// was written in since (live.js) keeps what it has
return (buffer, count, text, last, ack = Infinity) => {
  if (!buffer) return nodes[count]; // Real: an element by its number
  const ops = new Int32Array(buffer);
  let i = 0, at = 0;
  const read = (length) => text.slice(at, (at += length));
  while (i < count) {
    switch (ops[i++]) {
      case 0: nodes[ops[i++]] = document.createTextNode(read(ops[i++])); break;
      case 1: {
        const n = ops[i++], tag = names[ops[i++]];
        nodes[n] = ops[i++] ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
        break;
      }
      case 2: nodes[ops[i++]].setAttribute(names[ops[i++]], read(ops[i++])); break;
      case 3: nodes[ops[i++]].removeAttribute(names[ops[i++]]); break;
      case 4: nodes[ops[i++]].style.setProperty(names[ops[i++]], read(ops[i++])); break;
      case 5: nodes[ops[i++]].style.removeProperty(names[ops[i++]]); break;
      // the cursor goes to the end of a field that is written, even with what
      // it has, so it is only written with something else
      case 6: { const n = nodes[ops[i++]], v = read(ops[i++]); if (n.value !== v && !(n.vefSent > ack)) n.value = v; break; }
      case 7: { const n = nodes[ops[i++]], on = ops[i++] === 1; if (n.checked !== on && !(n.vefSent > ack)) n.checked = on; break; }
      case 8: nodes[ops[i++]].data = read(ops[i++]); break;
      case 9: nodes[ops[i++]].appendChild(nodes[ops[i++]]); break;
      case 10: {
        const n = nodes[ops[i++]], keep = ops[i++];
        if (keep === 0) n.textContent = "";
        else while (n.childNodes.length > keep) n.lastChild.remove();
        break;
      }
      case 11: { const c = ops[i++]; nodes[c] = nodes[ops[i++]].childNodes[ops[i++]] ?? null; break; }
      case 12: nodes[ops[i++]].replaceWith(nodes[ops[i++]]); break;
      case 13: nodes[ops[i++]].childNodes[ops[i++]].remove(); break;
      case 14: nodes[ops[i++]].insertBefore(nodes[ops[i++]], nodes[ops[i++]]); break;
      case 15: names.push(read(ops[i++])); break;
      case 16: paint(nodes[ops[i++]]); break; // of a server's: the next of what the message paints
    }
  }
  if (last) nodes = [root];
};
