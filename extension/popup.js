document.getElementById('open').onclick = async () => {
  const url = chrome.runtime.getURL('app.html');
  const existing = (await chrome.tabs.query({})).find(tab => tab.url === url);
  if (existing) {
    await chrome.windows.update(existing.windowId, { focused: true });
    await chrome.tabs.update(existing.id, { active: true });
  } else await chrome.tabs.create({ url });
  window.close();
};
