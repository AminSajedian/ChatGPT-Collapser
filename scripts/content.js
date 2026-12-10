(function () {
  "use strict";

  /* ------------------------------------------------------------------------
   * ChatGPT Collapser
   *
   * ChatGPT ships several different DOMs (logged-in app, logged-out /
   * mobile-web app, older builds). Instead of relying on deep, brittle
   * `div > div > div` paths, we look for a message "turn" with one of the
   * known selectors and then for the element that holds the message text.
   * ---------------------------------------------------------------------- */

  /** Selectors that identify one conversation turn (one message). */
  const TURN_SELECTORS = [
    "[data-content-search-unit-key]", // logged-in UI (late 2026)
    "li[data-message-role]", // logged-out / mobile-web UI (2026)
    'article[data-testid^="conversation-turn"]', // older logged-in UI
    "article[data-turn]",
    '[data-testid^="conversation-turn"]',
  ];

  /**
   * Selectors, in priority order, for the element inside a turn that holds
   * the message content. Only this element is collapsed, so action buttons
   * (copy, edit, share …) remain visible.
   */
  const CONTENT_SELECTORS = [
    "[data-assistant-markdown-root]",
    "[data-response-body]",
    "[data-user-message-bubble]",
    "[data-message-author-role]",
    ".markdown",
  ];

  const COLLAPSED_HEIGHT = 150; // px
  const TRANSITION_MS = 350;

  const ATTR_COLLAPSED = "data-cc-collapsed";
  // Flags on ChatGPT's own elements are data attributes, not classes: React
  // rewrites `class` when it re-renders a message, which would drop them.
  const ATTR_TURN = "data-cc-turn";
  const ATTR_CONTENT = "data-cc-content";
  const CLS_BTN_WRAP = "cc-btn-wrap";
  const CLS_BTN = "cc-btn";
  const CLS_GLOBAL_BTN = "cc-global-btn";
  const ATTR_INSIDE = "data-cc-inside"; // button placed inside the message
  const ATTR_USER = "data-cc-user"; // turn is a user message
  const ATTR_SHORT = "data-cc-short"; // message is too short to need collapsing

  const BTN_OUTSIDE_SPACE = 40; // px needed to the right of a message

  /* ------------------------------ Styles -------------------------------- */

  const STYLE_ID = "chatgpt-collapser-style";

  const injectStyles = () => {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      [${ATTR_TURN}] { position: relative; }

      [${ATTR_CONTENT}] {
        transition: max-height ${TRANSITION_MS}ms ease;
      }

      [${ATTR_COLLAPSED}="true"]:not([${ATTR_SHORT}]) [${ATTR_CONTENT}] {
        max-height: ${COLLAPSED_HEIGHT}px !important;
        overflow: hidden !important;
        -webkit-mask-image: linear-gradient(to bottom, #000 55%, transparent 100%);
        mask-image: linear-gradient(to bottom, #000 55%, transparent 100%);
      }

      /* Zero-height sticky rail so the button follows the message while scrolling. */
      .${CLS_BTN_WRAP} {
        position: sticky;
        top: var(--cc-sticky-top, 64px);
        height: 0;
        z-index: 5;
        pointer-events: none;
      }

      .${CLS_BTN}, .${CLS_GLOBAL_BTN} {
        all: unset;
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        pointer-events: auto;
        color: inherit;
        background: var(--cc-bg, Canvas);
        border: 1px solid color-mix(in srgb, currentColor 35%, transparent);
        font: 11px/1 system-ui, sans-serif;
        opacity: 0.75;
        transition: opacity 0.15s ease, transform 0.2s ease;
        user-select: none;
      }
      .${CLS_BTN}:hover, .${CLS_GLOBAL_BTN}:hover { opacity: 1; }
      .${CLS_BTN}:focus-visible, .${CLS_GLOBAL_BTN}:focus-visible {
        outline: 2px solid color-mix(in srgb, currentColor 60%, transparent);
        outline-offset: 2px;
      }

      .${CLS_BTN} {
        position: absolute;
        top: 4px;
        right: -34px;
        width: 24px;
        height: 24px;
        border-radius: 50%;
        transform: scaleY(-1); /* ▲ = expanded, click to collapse */
      }
      [${ATTR_COLLAPSED}="true"] > .${CLS_BTN_WRAP} .${CLS_BTN} {
        transform: scaleY(1); /* ▼ = collapsed, click to expand */
      }

      /* Not enough room beside the message (narrow window / mobile layout):
         put the button inside the message instead. */
      [${ATTR_INSIDE}] > .${CLS_BTN_WRAP} .${CLS_BTN} { right: 0; }
      [${ATTR_INSIDE}][${ATTR_USER}] > .${CLS_BTN_WRAP} .${CLS_BTN} { right: auto; left: 0; }
      [${ATTR_INSIDE}]:not([${ATTR_USER}]) [${ATTR_CONTENT}] { padding-right: 32px; }

      .${CLS_GLOBAL_BTN} {
        position: fixed;
        right: 16px;
        bottom: 96px;
        z-index: 2147483000;
        padding: 6px 8px;
        border-radius: 999px;
      }
      .${CLS_GLOBAL_BTN}[hidden],
      [${ATTR_SHORT}] > .${CLS_BTN_WRAP} { display: none; }

      @media (prefers-reduced-motion: reduce) {
        [${ATTR_CONTENT}], .${CLS_BTN}, .${CLS_GLOBAL_BTN} { transition: none; }
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  };

  /* ----------------------------- Helpers -------------------------------- */

  const isTransparent = (color) =>
    !color ||
    color === "transparent" ||
    /rgba?\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)/.test(color);

  /**
   * Finds the effective background colour behind an element, so the
   * buttons match ChatGPT's light/dark theme without relying on its CSS
   * variables (which have changed between releases).
   */
  const effectiveBackground = (el) => {
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const bg = getComputedStyle(node).backgroundColor;
      if (!isTransparent(bg)) return bg;
    }
    return "";
  };

  const updateThemeVars = (sampleEl) => {
    const root = document.documentElement;
    const bg = effectiveBackground(sampleEl || document.body);
    if (bg) root.style.setProperty("--cc-bg", bg);

    // Keep the sticky button below ChatGPT's fixed/sticky top bar.
    let top = 8;
    for (const header of document.querySelectorAll("header, [role='banner']")) {
      const rect = header.getBoundingClientRect();
      if (rect.height > 0 && rect.top <= 1 && isPinned(header)) {
        top = Math.max(top, Math.round(rect.bottom) + 4);
      }
    }
    root.style.setProperty("--cc-sticky-top", `${top}px`);
  };

  /** True if the element (or an ancestor) is fixed/sticky, i.e. stays on screen. */
  const isPinned = (el) => {
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      const pos = getComputedStyle(node).position;
      if (pos === "fixed" || pos === "sticky") return true;
    }
    return false;
  };

  /** Puts the button beside the message if there's room, otherwise inside it. */
  const updatePlacement = (turn) => {
    const right = turn.getBoundingClientRect().right;
    const viewport = document.documentElement.clientWidth;
    setFlag(turn, ATTR_INSIDE, right + BTN_OUTSIDE_SPACE > viewport);
  };

  /** Returns all outermost conversation turns on the page. */
  const getTurns = () => {
    const found = new Set(document.querySelectorAll(TURN_SELECTORS.join(",")));
    // Drop turns nested inside another matched turn.
    return [...found].filter((el) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (found.has(p)) return false;
      }
      return true;
    });
  };

  /** Returns the element holding the message content inside a turn. */
  const getContent = (turn) => {
    for (const sel of CONTENT_SELECTORS) {
      const el = turn.querySelector(sel);
      if (el) return el;
    }
    return null;
  };

  /** Sets or removes a boolean data attribute. */
  const setFlag = (el, attr, on) => {
    if (on) {
      if (!el.hasAttribute(attr)) el.setAttribute(attr, "");
    } else if (el.hasAttribute(attr)) {
      el.removeAttribute(attr);
    }
  };

  /** The element that scrolls the conversation (ChatGPT may use an inner container). */
  const getScrollParent = (el) => {
    for (let node = el?.parentElement; node && node !== document.body; node = node.parentElement) {
      const { overflowY } = getComputedStyle(node);
      if (/(auto|scroll|overlay)/.test(overflowY) && node.scrollHeight > node.clientHeight) {
        return node === document.documentElement ? window : node;
      }
    }
    return window;
  };

  const isCollapsed = (turn) => turn.getAttribute(ATTR_COLLAPSED) === "true";

  /* --------------------------- Collapse logic --------------------------- */

  /**
   * Collapses or expands one turn.
   * @param {HTMLElement} turn
   * @param {boolean} collapse
   * @param {{ scroll?: boolean, animate?: boolean }} [options]
   */
  const setCollapsed = (turn, collapse, { scroll = true, animate = true } = {}) => {
    const content = getContent(turn);
    if (!content || collapse === isCollapsed(turn)) {
      if (!content) turn.setAttribute(ATTR_COLLAPSED, String(collapse));
      return;
    }

    clearTimeout(content._ccTimer);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const doAnimate = animate && !reduceMotion;

    if (collapse) {
      // If the top of the message is above the viewport, bring it back into
      // view so the user doesn't lose their place.
      if (scroll && turn.getBoundingClientRect().top < 0) {
        turn.scrollIntoView({ behavior: doAnimate ? "smooth" : "auto", block: "start" });
      }
      if (doAnimate) {
        content.style.maxHeight = `${content.scrollHeight}px`;
        void content.offsetHeight; // force reflow so the transition starts from here
      }
      turn.setAttribute(ATTR_COLLAPSED, "true");
      content.style.maxHeight = "";
    } else {
      turn.setAttribute(ATTR_COLLAPSED, "false");
      if (doAnimate) {
        content.style.maxHeight = `${COLLAPSED_HEIGHT}px`;
        void content.offsetHeight;
        content.style.maxHeight = `${content.scrollHeight}px`;
        // Remove the limit afterwards so streaming / resized content isn't clipped.
        content._ccTimer = setTimeout(() => {
          content.style.maxHeight = "";
        }, TRANSITION_MS + 50);
      } else {
        content.style.maxHeight = "";
      }
    }

    const btn = turn.querySelector(`:scope > .${CLS_BTN_WRAP} .${CLS_BTN}`);
    if (btn) {
      btn.setAttribute("aria-expanded", String(!collapse));
      btn.title = collapse ? "Expand message" : "Collapse message";
    }
  };

  const toggleAll = () => {
    const turns = getTurns();
    if (!turns.length) return;
    turns.forEach(enhanceTurn);
    updateThemeVars(turns[0]);
    const collapse = turns.some((t) => !isCollapsed(t));
    // Keep the message that's currently on screen in place while the
    // others above it change height.
    const anchor =
      turns.find((t) => t.getBoundingClientRect().bottom > 0) || turns[0];
    const before = anchor.getBoundingClientRect().top;
    turns.forEach((t) => setCollapsed(t, collapse, { scroll: false, animate: false }));
    const after = anchor.getBoundingClientRect().top;
    if (before !== after) getScrollParent(anchor).scrollBy(0, after - before);
    updateGlobalButton(turns);
  };

  /* ------------------------------ UI ------------------------------------ */

  const createButton = (className, text, title, onClick) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = text;
    btn.title = title;
    btn.setAttribute("aria-label", title);
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick(e);
    });
    return btn;
  };

  const enhanceTurn = (turn) => {
    const content = getContent(turn);
    if (!content) return;

    setFlag(turn, ATTR_TURN, true);
    const role =
      turn.getAttribute("data-message-role") ||
      turn.querySelector("[data-message-author-role]")?.getAttribute("data-message-author-role") ||
      (turn.querySelector("[data-user-message-bubble]") ? "user" : "assistant");
    setFlag(turn, ATTR_USER, role === "user");
    updatePlacement(turn);
    // scrollHeight is the full height even while collapsed.
    setFlag(turn, ATTR_SHORT, content.scrollHeight <= COLLAPSED_HEIGHT);
    resizeObserver?.observe(turn);
    // Content nodes can be re-rendered by ChatGPT; re-tag the current one.
    // Only one content element per turn (it may have been re-rendered).
    turn.querySelectorAll(`[${ATTR_CONTENT}]`).forEach((el) => {
      if (el !== content) el.removeAttribute(ATTR_CONTENT);
    });
    setFlag(content, ATTR_CONTENT, true);
    if (!turn.hasAttribute(ATTR_COLLAPSED)) turn.setAttribute(ATTR_COLLAPSED, "false");

    if (turn.querySelector(`:scope > .${CLS_BTN_WRAP}`)) return;

    const wrap = document.createElement("div");
    wrap.className = CLS_BTN_WRAP;
    const btn = createButton(CLS_BTN, "▼", "Collapse message", () => {
      enhanceTurn(turn); // make sure the current content element is tagged
      updateThemeVars(turn);
      setCollapsed(turn, !isCollapsed(turn));
      updateGlobalButton();
    });
    btn.setAttribute("aria-expanded", String(!isCollapsed(turn)));
    wrap.appendChild(btn);
    turn.prepend(wrap);
  };

  const getGlobalButton = () => {
    let btn = document.querySelector(`.${CLS_GLOBAL_BTN}`);
    if (!btn) {
      btn = createButton(CLS_GLOBAL_BTN, "▼▲", "Collapse all messages", toggleAll);
      document.body.appendChild(btn);
    }
    return btn;
  };

  const updateGlobalButton = (turns = getTurns()) => {
    const btn = getGlobalButton();
    btn.hidden = turns.length === 0;
    const allCollapsed = turns.length > 0 && turns.every(isCollapsed);
    const label = allCollapsed ? "Expand all messages" : "Collapse all messages";
    btn.title = label;
    btn.setAttribute("aria-label", label);
  };

  /* ---------------------------- Bootstrap ------------------------------- */

  let scheduled = false;
  let themed = false;

  // Layout changes (sidebar opened/closed, window resized) move the messages
  // without DOM mutations, so re-check button placement when sizes change.
  let layoutScheduled = false;
  const onLayoutChange = () => {
    if (layoutScheduled) return;
    layoutScheduled = true;
    requestAnimationFrame(() => {
      layoutScheduled = false;
      const turns = getTurns();
      updateThemeVars(turns[0]);
      turns.forEach(updatePlacement);
    });
  };
  const resizeObserver =
    typeof ResizeObserver === "function" ? new ResizeObserver(onLayoutChange) : null;

  const refresh = () => {
    scheduled = false;
    injectStyles();
    const turns = getTurns();
    turns.forEach(enhanceTurn);
    if (turns.length && !themed) {
      updateThemeVars(turns[0]);
      themed = true;
    }
    updateGlobalButton(turns);
  };

  const scheduleRefresh = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(refresh);
  };

  const start = () => {
    refresh();
    new MutationObserver(scheduleRefresh).observe(document.body, {
      childList: true,
      subtree: true,
    });
    // Theme can change (light/dark) without DOM mutations we listen to.
    window
      .matchMedia("(prefers-color-scheme: dark)")
      .addEventListener("change", onLayoutChange);
    window.addEventListener("resize", onLayoutChange);
    resizeObserver?.observe(document.documentElement);
    // ChatGPT's own light/dark switch changes classes on <html>.
    new MutationObserver(onLayoutChange).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });
  };

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
