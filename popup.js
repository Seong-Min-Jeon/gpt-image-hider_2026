const STORAGE_KEY = "hideChatGptImages";

const enabledToggle = document.getElementById("enabled");
const status = document.getElementById("status");

function render(enabled) {
  enabledToggle.checked = enabled;
  status.textContent = enabled
    ? "Large image previews and generated images are hidden."
    : "Images are visible on chatgpt.com.";
}

chrome.storage.sync.get({ [STORAGE_KEY]: true }, (result) => {
  render(Boolean(result[STORAGE_KEY]));
});

enabledToggle.addEventListener("change", () => {
  const enabled = enabledToggle.checked;
  chrome.storage.sync.set({ [STORAGE_KEY]: enabled }, () => {
    render(enabled);
  });
});
