const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

function decodeEntities(str) {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

class TextNode {
  constructor(text, ownerDocument) {
    this.nodeType = 3;
    this.data = text;
    this.parentNode = null;
    this.ownerDocument = ownerDocument;
  }
  get textContent() {
    return this.data;
  }
}

class ElementNode {
  constructor(tagName, ownerDocument) {
    this.nodeType = 1;
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.parentNode = null;
    this.childNodes = [];
    this.attributes = new Map();
    this._listeners = new Map();
    this._value = undefined;
    this.open = false;
  }

  get isConnected() {
    let cur = this;
    while (cur) {
      if (cur === this.ownerDocument.root) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  get id() {
    return this.getAttribute('id') || '';
  }

  set id(val) {
    this.setAttribute('id', val);
  }

  get className() {
    return this.getAttribute('class') || '';
  }

  set className(val) {
    this.setAttribute('class', val);
  }

  get classList() {
    return {
      contains: (cls) => this.className.split(/\s+/).includes(cls),
    };
  }

  get disabled() {
    return this.attributes.has('disabled');
  }

  set disabled(val) {
    if (val) this.attributes.set('disabled', '');
    else this.attributes.delete('disabled');
  }

  get hidden() {
    return this.attributes.has('hidden');
  }

  set hidden(val) {
    if (val) this.attributes.set('hidden', '');
    else this.attributes.delete('hidden');
  }

  get value() {
    if (this._value !== undefined) return this._value;
    if (this.tagName === 'SELECT') {
      const options = this.querySelectorAll('option');
      const selected = options.find((o) => o.attributes.has('selected')) || options[0];
      return selected ? (selected.getAttribute('value') ?? selected.textContent) : '';
    }
    return this.getAttribute('value') || '';
  }

  set value(val) {
    this._value = String(val);
    if (this.tagName === 'INPUT') {
      this.setAttribute('value', String(val));
    }
  }

  getAttribute(name) {
    const key = name.toLowerCase();
    return this.attributes.has(key) ? this.attributes.get(key) : null;
  }

  setAttribute(name, value) {
    this.attributes.set(name.toLowerCase(), String(value));
  }

  removeAttribute(name) {
    this.attributes.delete(name.toLowerCase());
  }

  appendChild(node) {
    node.parentNode = this;
    this.childNodes.push(node);
    return node;
  }

  get textContent() {
    return this.childNodes.map((c) => c.textContent).join('');
  }

  set textContent(val) {
    this.childNodes = [];
    if (val !== null && val !== undefined && String(val) !== '') {
      this.appendChild(new TextNode(String(val), this.ownerDocument));
    }
  }

  get innerHTML() {
    return this.childNodes.map((c) => (c.nodeType === 3 ? c.data : c.outerHTML)).join('');
  }

  set innerHTML(html) {
    this.childNodes = [];
    parseHtmlInto(this, String(html || ''), this.ownerDocument);
  }

  get outerHTML() {
    const tag = this.tagName.toLowerCase();
    const attrs = Array.from(this.attributes.entries())
      .map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${v}"`))
      .join('');
    if (VOID_TAGS.has(tag)) return `<${tag}${attrs}>`;
    return `<${tag}${attrs}>${this.innerHTML}</${tag}>`;
  }

  addEventListener(type, fn) {
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    this._listeners.get(type).push(fn);
  }

  dispatchEvent(event) {
    const ev = {
      type: event.type,
      target: this,
      currentTarget: this,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...event,
    };
    const handlers = this._listeners.get(ev.type) || [];
    for (const fn of [...handlers]) {
      fn(ev);
    }
    return !ev.defaultPrevented;
  }

  click() {
    if (this.disabled) return;
    this.dispatchEvent({ type: 'click' });
    if (this.tagName === 'BUTTON' && (this.getAttribute('type') || 'submit') === 'submit') {
      const form = this.closest('form');
      if (form) form.dispatchEvent({ type: 'submit' });
    }
  }

  focus() {
    this.ownerDocument.activeElement = this;
  }

  showModal() {
    this.open = true;
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent({ type: 'close' });
  }

  matches(selector) {
    return selector.split(',').some((part) => matchSimpleSelector(this, part.trim()));
  }

  closest(selector) {
    let cur = this;
    while (cur && cur.nodeType === 1) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }

  querySelectorAll(selector) {
    const out = [];
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 1) {
          if (child.matches(selector)) out.push(child);
          walk(child);
        }
      }
    };
    walk(this);
    return out;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
}

function matchSimpleSelector(el, selector) {
  if (!selector) return false;
  // Support descendant combinator "a b"
  const parts = selector.trim().split(/\s+/);
  if (parts.length > 1) {
    const last = parts[parts.length - 1];
    if (!matchCompound(el, last)) return false;
    let cur = el.parentNode;
    for (let i = parts.length - 2; i >= 0; i -= 1) {
      let found = false;
      while (cur && cur.nodeType === 1) {
        if (matchCompound(cur, parts[i])) {
          found = true;
          cur = cur.parentNode;
          break;
        }
        cur = cur.parentNode;
      }
      if (!found) return false;
    }
    return true;
  }
  return matchCompound(el, parts[0]);
}

function matchCompound(el, compound) {
  let rest = compound;
  const notRegex = /:not\(([^)]+)\)/g;
  let notMatch;
  while ((notMatch = notRegex.exec(compound)) !== null) {
    if (matchCompound(el, notMatch[1])) return false;
  }
  rest = rest.replace(notRegex, '');

  const attrRegex = /\[([^=\]]+)(?:="([^"]*)")?\]/g;
  let attrMatch;
  while ((attrMatch = attrRegex.exec(rest)) !== null) {
    const [, attrName, expected] = attrMatch;
    if (!el.attributes.has(attrName.toLowerCase())) return false;
    if (expected !== undefined && el.getAttribute(attrName) !== expected) return false;
  }
  rest = rest.replace(attrRegex, '');

  if (rest.includes(':disabled')) {
    if (!el.disabled) return false;
    rest = rest.replace(':disabled', '');
  }

  const tokens = rest.match(/([#.][^#.]+|[^#.]+)/g) || [];
  for (const tok of tokens) {
    if (tok.startsWith('#')) {
      if (el.id !== tok.slice(1)) return false;
    } else if (tok.startsWith('.')) {
      if (!el.classList.contains(tok.slice(1))) return false;
    } else if (tok !== '*') {
      if (el.tagName !== tok.toUpperCase()) return false;
    }
  }
  return true;
}

function parseAttributes(raw) {
  const attrs = new Map();
  const regex = /([:@a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = regex.exec(raw)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? '';
    attrs.set(key, decodeEntities(val));
  }
  return attrs;
}

function parseHtmlInto(parent, html, doc) {
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, '');
  const tokenRegex = /(<\/?[a-zA-Z][^>]*>)/g;
  const stack = [parent];
  let lastIdx = 0;
  let match;

  while ((match = tokenRegex.exec(cleaned)) !== null) {
    if (match.index > lastIdx) {
      const txt = decodeEntities(cleaned.slice(lastIdx, match.index));
      if (txt) stack[stack.length - 1].appendChild(new TextNode(txt, doc));
    }
    lastIdx = tokenRegex.lastIndex;
    const token = match[1];

    if (token.startsWith('</')) {
      const closeTag = token.slice(2, -1).trim().toUpperCase();
      for (let i = stack.length - 1; i > 0; i -= 1) {
        if (stack[i].tagName === closeTag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const selfClosing = token.endsWith('/>');
    const inner = token.slice(1, selfClosing ? -2 : -1).trim();
    const spaceIdx = inner.search(/\s/);
    const tagName = (spaceIdx === -1 ? inner : inner.slice(0, spaceIdx)).toLowerCase();
    const attrStr = spaceIdx === -1 ? '' : inner.slice(spaceIdx + 1);

    const el = new ElementNode(tagName, doc);
    for (const [k, v] of parseAttributes(attrStr)) {
      el.attributes.set(k, v);
    }
    stack[stack.length - 1].appendChild(el);

    if (!selfClosing && !VOID_TAGS.has(tagName)) {
      stack.push(el);
    }
  }

  if (lastIdx < cleaned.length) {
    const txt = decodeEntities(cleaned.slice(lastIdx));
    if (txt) stack[stack.length - 1].appendChild(new TextNode(txt, doc));
  }
}

export function createDomFromHtml(html) {
  const doc = {
    title: '',
    activeElement: null,
    root: null,
    createElement(tag) {
      return new ElementNode(tag, doc);
    },
    querySelector(sel) {
      return doc.root.querySelector(sel);
    },
    querySelectorAll(sel) {
      return doc.root.querySelectorAll(sel);
    },
  };
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const bodyHtml = bodyMatch ? bodyMatch[1] : html;
  doc.root = new ElementNode('body', doc);
  doc.root.innerHTML = bodyHtml;
  return doc;
}
