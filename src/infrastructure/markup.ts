import { Parser } from "htmlparser2";

const ignored = new Set(["script", "style", "template", "noscript", "svg", "iframe", "head"]);
const block = new Set(["p", "div", "br", "hr", "li", "section", "article", "tr", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6"]);

// Feed HTML is converted to text once, never inserted as markup in either client.
export function visibleText(html: string) {
  if (!/[<&]/.test(html)) return html.replace(/\s+/g, " ").trim();
  const chunks: string[] = [];
  let depth = 0;
  const parser = new Parser({
    onopentag(name, attrs) {
      if (depth || ignored.has(name) || Object.hasOwn(attrs, "hidden") || attrs["aria-hidden"] === "true") depth++;
      else if (block.has(name)) chunks.push(" ");
    },
    ontext(value) { if (!depth) chunks.push(value); },
    onclosetag(name) {
      if (depth) depth--;
      else if (block.has(name)) chunks.push(" ");
    },
  }, { decodeEntities: true });
  parser.end(html);
  return chunks.join("").replace(/\s+/g, " ").trim();
}
