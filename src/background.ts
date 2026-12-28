import { analyzeTab, canAnalyze, forgetHeaders, saveHeaders, showCount } from "./analyze";

const PAGES: chrome.webRequest.RequestFilter = { urls: ["http://*/*", "https://*/*"], types: ["main_frame"] };

chrome.webRequest.onResponseStarted.addListener(
  ({ tabId, url, responseHeaders }) => {
    if (tabId >= 0) void saveHeaders(tabId, url, responseHeaders ?? []);
  },
  PAGES,
  ["responseHeaders"],
);

chrome.tabs.onRemoved.addListener((tabId) => void forgetHeaders(tabId));

chrome.tabs.onUpdated.addListener(async (tabId, { status }, { url }) => {
  if (status !== "complete" || !canAnalyze(url)) return;
  try {
    const { detections } = await analyzeTab(tabId, url);
    await showCount(tabId, detections.length);
  } catch {
    // closed tab or protected page: the popup explains it if it is opened
  }
});

chrome.runtime.onInstalled.addListener(() => {
  void chrome.action.setBadgeBackgroundColor({ color: "#333b4b" });
  void chrome.action.setBadgeTextColor({ color: "#ffffff" });
});
