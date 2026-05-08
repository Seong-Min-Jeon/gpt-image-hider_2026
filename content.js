const STORAGE_KEY = "hideChatGptImages";
const TARGET_SELECTOR = "img, picture, canvas, video, figure, [style*='background-image']";
const HIDDEN_ATTR = "data-cih-hidden";
const RESCAN_INTERVAL_MS = 1500;

let isEnabled = true;
let rescanTimer = null;

function getNumericSize(value) {
  return Number.isFinite(value) ? value : 0;
}

function getImageLikeSource(node) {
  if (node instanceof HTMLImageElement) {
    return node.currentSrc || node.src || "";
  }

  if (node instanceof HTMLVideoElement) {
    return node.currentSrc || node.poster || "";
  }

  const image = node.querySelector?.("img");
  if (image) {
    return image.currentSrc || image.src || "";
  }

  const video = node.querySelector?.("video");
  if (video) {
    return video.currentSrc || video.poster || "";
  }

  if (node instanceof Element) {
    return window.getComputedStyle(node).backgroundImage || "";
  }

  return "";
}

function getMediaSize(node) {
  const rect = node.getBoundingClientRect();
  let width = getNumericSize(rect.width);
  let height = getNumericSize(rect.height);

  if (node instanceof HTMLImageElement) {
    width = Math.max(width, getNumericSize(node.naturalWidth), getNumericSize(node.width));
    height = Math.max(height, getNumericSize(node.naturalHeight), getNumericSize(node.height));
  } else if (node instanceof HTMLVideoElement) {
    width = Math.max(width, getNumericSize(node.videoWidth), getNumericSize(node.clientWidth));
    height = Math.max(height, getNumericSize(node.videoHeight), getNumericSize(node.clientHeight));
  } else {
    const image = node.querySelector?.("img");
    if (image) {
      width = Math.max(width, getNumericSize(image.naturalWidth), getNumericSize(image.width));
      height = Math.max(height, getNumericSize(image.naturalHeight), getNumericSize(image.height));
    }
  }

  return { width, height };
}

function isInsideChatContent(node) {
  return Boolean(
    node.closest(
      [
        "main article",
        "main [data-message-author-role]",
        "main [data-testid*='conversation' i]",
        "[role='dialog'] article",
        "[role='dialog']"
      ].join(", ")
    )
  );
}

function isExcluded(node) {
  if (
    node.closest(
      [
        "nav",
        "aside",
        "header",
        "footer",
        "button",
        "form",
        "[role='navigation']",
        "[aria-label*='sidebar' i]",
        "[data-testid*='sidebar' i]"
      ].join(", ")
    )
  ) {
    return true;
  }

  const altText = [
    node.getAttribute("alt") || "",
    node.getAttribute("aria-label") || "",
    node.querySelector?.("img")?.getAttribute("alt") || ""
  ]
    .join(" ")
    .toLowerCase();

  return /(avatar|profile|logo|icon)/.test(altText);
}

function getAnchor(node) {
  const figure = node.closest("figure");
  if (figure) {
    return figure;
  }

  if (node.tagName === "PICTURE") {
    return node;
  }

  const picture = node.closest("picture");
  if (picture) {
    return picture;
  }

  return node;
}

function hasRoundedCardStyle(node) {
  if (!(node instanceof Element)) {
    return false;
  }

  const style = window.getComputedStyle(node);
  const className = typeof node.className === "string" ? node.className : "";

  return (
    style.overflow === "hidden" ||
    style.overflow === "clip" ||
    style.borderRadius !== "0px" ||
    /\brounded|overflow-hidden|overflow-clip\b/i.test(className)
  );
}

function getCardContainer(node) {
  const anchor = getAnchor(node);
  if (!(anchor instanceof Element)) {
    return anchor;
  }

  const mediaRect = anchor.getBoundingClientRect();
  let bestMatch = anchor;
  let current = anchor.parentElement;

  while (current && isInsideChatContent(current)) {
    const rect = current.getBoundingClientRect();
    const style = window.getComputedStyle(current);
    const widthDiff = Math.abs(rect.width - mediaRect.width);
    const heightDiff = Math.abs(rect.height - mediaRect.height);
    const isAbsoluteLayer = style.position === "absolute";
    const looksLikeCard = hasRoundedCardStyle(current);
    const similarSize = widthDiff <= 48 && heightDiff <= 96;

    if (!isAbsoluteLayer && looksLikeCard && similarSize) {
      bestMatch = current;
    }

    current = current.parentElement;
  }

  return bestMatch;
}

function isLikelyLargeImage(node) {
  if (!isInsideChatContent(node) || isExcluded(node)) {
    return false;
  }

  const source = getImageLikeSource(node);
  const { width, height } = getMediaSize(node);
  const area = width * height;
  const hasFigureContainer = node instanceof Element && Boolean(node.closest("figure"));
  const hasBackgroundImage =
    node instanceof Element && window.getComputedStyle(node).backgroundImage !== "none";

  const likelyChatImage = /(blob:|data:|openaiusercontent|oaiusercontent|dalle)/i.test(source);
  const largeEnough = width >= 64 || height >= 64 || area >= 10000;

  return likelyChatImage || largeEnough || hasFigureContainer || hasBackgroundImage;
}

function hideTarget(node) {
  const target = getCardContainer(node);
  if (!target || target.getAttribute(HIDDEN_ATTR) === "true" || !isLikelyLargeImage(target)) {
    return;
  }

  target.setAttribute(HIDDEN_ATTR, "true");
  target.classList.add("cih-hidden-media");
}

function restoreHiddenTargets() {
  document.querySelectorAll(`[${HIDDEN_ATTR}='true']`).forEach((node) => {
    node.removeAttribute(HIDDEN_ATTR);
    node.classList.remove("cih-hidden-media");
  });
}

function scan(root) {
  if (!isEnabled) {
    return;
  }

  const elements = [];

  if (root instanceof Element && root.matches(TARGET_SELECTOR)) {
    elements.push(root);
  }

  if (root instanceof Element || root instanceof Document) {
    elements.push(...root.querySelectorAll(TARGET_SELECTOR));
  }

  elements.forEach(hideTarget);
}

function startRescanLoop() {
  if (rescanTimer !== null) {
    return;
  }

  rescanTimer = window.setInterval(() => {
    scan(document);
  }, RESCAN_INTERVAL_MS);
}

function stopRescanLoop() {
  if (rescanTimer === null) {
    return;
  }

  window.clearInterval(rescanTimer);
  rescanTimer = null;
}

function setEnabled(nextValue) {
  isEnabled = nextValue;
  document.documentElement.classList.toggle("cih-enabled", isEnabled);

  if (isEnabled) {
    startRescanLoop();
    scan(document);
    window.requestAnimationFrame(() => scan(document));
    return;
  }

  stopRescanLoop();
  restoreHiddenTargets();
}

chrome.storage.sync.get({ [STORAGE_KEY]: true }, (result) => {
  setEnabled(Boolean(result[STORAGE_KEY]));
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "sync" || !changes[STORAGE_KEY]) {
    return;
  }

  setEnabled(Boolean(changes[STORAGE_KEY].newValue));
});

const observer = new MutationObserver((mutations) => {
  if (!isEnabled) {
    return;
  }

  for (const mutation of mutations) {
    mutation.addedNodes.forEach((node) => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        scan(node);
      }
    });
  }
});

observer.observe(document.documentElement, {
  childList: true,
  subtree: true
});

document.addEventListener(
  "load",
  (event) => {
    if (event.target instanceof Element) {
      scan(event.target);
    }
  },
  true
);
