globalThis.YTConnectDevice = {
  chooseTab(tabs) {
    // Prefer a playing tab, then the tab with the most recent playback activity.
    let best;
    let bestPriority = -1;
    for (const tab of tabs.values()) {
      const priority = tab.state?.playing || tab.holding ? 2 : Number(Boolean(tab.state));
      if (priority > bestPriority || (priority === bestPriority && tab.activity > best.activity)) {
        best = tab;
        bestPriority = priority;
      }
    }
    return best;
  },
};
