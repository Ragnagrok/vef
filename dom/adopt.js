// Whether a page that came as HTML (Vef.Tree's toPage) has the nodes the
// program sees. It is the body of a function of the element where it is shown
// and of how many there are. HTML joins two texts, and has none that is empty:
// a comment says where. What a browser mends as it reads, as a row with no
// tbody around it, makes the count another, and the page is made again.
const root = arguments[0], count = +arguments[1];
const marks = document.createTreeWalker(root, 128), nodes = document.createTreeWalker(root, 5);
const all = [];
while (marks.nextNode()) all.push(marks.currentNode);
for (const mark of all) mark.data === "0" ? mark.replaceWith(document.createTextNode("")) : mark.remove();
let n = 0;
while (nodes.nextNode()) n++;
return n === count;
