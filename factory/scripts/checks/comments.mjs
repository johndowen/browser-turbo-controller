const KEEP_JS =
  /^(?:\/\/\s*(?:@ts-expect-error|biome-ignore|v8 ignore)|\/\/\/\s*<reference|\/\*\s*(?:biome-ignore|v8 ignore))/;
const KEEP_HASH = /^#(?:!|\s*(?:syntax=|yaml-language-server:))/;

export function commentKind(path) {
  if (/\.(?:[cm]?[jt]sx?)$/.test(path)) return "js";
  if (/\.css$/.test(path)) return "css";
  if (/\.(?:sh|ya?ml)$/.test(path) || /(?:^|\/)Dockerfile$/.test(path))
    return "hash";
  return null;
}

const REGEX_PRECEDERS = new Set([
  "",
  "(",
  ",",
  "=",
  ":",
  "[",
  "!",
  "&",
  "|",
  "?",
  "{",
  "}",
  ";",
  "+",
  "-",
  "*",
  "%",
  "<",
  ">",
  "~",
  "^",
]);

function skipString(src, i) {
  const quote = src[i];
  let j = i + 1;
  while (j < src.length && src[j] !== quote && src[j] !== "\n") {
    j += src[j] === "\\" ? 2 : 1;
  }
  return j + 1;
}

function jsComments(src) {
  const found = [];
  const templateDepth = [];
  let braceDepth = 0;
  let lastSignificant = "";
  let i = 0;
  const skipTemplateBody = () => {
    while (i < src.length) {
      if (src[i] === "\\") i += 2;
      else if (src[i] === "`") {
        i++;
        return;
      } else if (src[i] === "$" && src[i + 1] === "{") {
        templateDepth.push(braceDepth);
        braceDepth++;
        i += 2;
        return;
      } else i++;
    }
  };
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];
    if (c === "/" && next === "/") {
      let end = src.indexOf("\n", i);
      if (end === -1) end = src.length;
      found.push({ start: i, end });
      i = end;
    } else if (c === "/" && next === "*") {
      let end = src.indexOf("*/", i + 2);
      end = end === -1 ? src.length : end + 2;
      found.push({ start: i, end });
      i = end;
    } else if (c === '"' || c === "'") {
      i = skipString(src, i);
      lastSignificant = '"';
    } else if (c === "`") {
      i++;
      skipTemplateBody();
      lastSignificant = "`";
    } else if (c === "/" && REGEX_PRECEDERS.has(lastSignificant)) {
      let j = i + 1;
      let inClass = false;
      while (j < src.length && src[j] !== "\n") {
        if (src[j] === "\\") j++;
        else if (src[j] === "[") inClass = true;
        else if (src[j] === "]") inClass = false;
        else if (src[j] === "/" && !inClass) break;
        j++;
      }
      i = j + 1;
      lastSignificant = "/";
    } else if (c === "{") {
      braceDepth++;
      lastSignificant = c;
      i++;
    } else if (c === "}") {
      braceDepth--;
      i++;
      if (templateDepth.length && templateDepth.at(-1) === braceDepth) {
        templateDepth.pop();
        skipTemplateBody();
      }
      lastSignificant = "}";
    } else {
      if (!/\s/.test(c)) lastSignificant = c;
      i++;
    }
  }
  return found;
}

function cssComments(src) {
  const found = [];
  let i = 0;
  while (i < src.length) {
    if (src[i] === '"' || src[i] === "'") i = skipString(src, i);
    else if (src[i] === "/" && src[i + 1] === "*") {
      let end = src.indexOf("*/", i + 2);
      end = end === -1 ? src.length : end + 2;
      found.push({ start: i, end });
      i = end;
    } else i++;
  }
  return found;
}

function hashComments(src) {
  const found = [];
  let i = 0;
  let quote = "";
  while (i < src.length) {
    const c = src[i];
    if (quote) {
      if (c === "\\" && quote === '"') i++;
      else if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "#" && (i === 0 || /[\s;|&(]/.test(src[i - 1]))) {
      let end = src.indexOf("\n", i);
      if (end === -1) end = src.length;
      found.push({ start: i, end });
      i = end;
      continue;
    }
    if (c === "\n") quote = "";
    i++;
  }
  return found;
}

export function findComments(path, src) {
  const kind = commentKind(path);
  if (!kind) return [];
  const raw =
    kind === "js"
      ? jsComments(src)
      : kind === "css"
        ? cssComments(src)
        : hashComments(src);
  return raw
    .filter((c) => {
      const text = src.slice(c.start, c.end);
      return kind === "hash" ? !KEEP_HASH.test(text) : !KEEP_JS.test(text);
    })
    .map((c) => ({
      ...c,
      line: src.slice(0, c.start).split("\n").length,
    }));
}

export function stripComments(path, src) {
  const comments = findComments(path, src);
  let out = src;
  for (const c of [...comments].reverse()) {
    const lineStart = out.lastIndexOf("\n", c.start - 1) + 1;
    let lineEnd = out.indexOf("\n", c.end);
    if (lineEnd === -1) lineEnd = out.length;
    const before = out.slice(lineStart, c.start);
    const after = out.slice(c.end, lineEnd);
    if (before.trim() === "" && after.trim() === "") {
      out =
        out.slice(0, lineStart) + out.slice(Math.min(lineEnd + 1, out.length));
    } else {
      out = `${out.slice(0, c.start).trimEnd()}${after}${out.slice(lineEnd)}`;
    }
  }
  return out;
}

export function commentProblems(path, src) {
  return findComments(path, src).map(
    (c) =>
      `${path}:${c.line} comment. Comments are not allowed: express it as a better name, a type, a test or a lint rule, or put the decision in the project's decision records.`,
  );
}
