// L'icona apre il pannello. Il clic è anche il permesso di vedere quella pagina: Chrome lo toglie da solo appena si cambia sito.
chrome.action.onClicked.addListener((scheda) => {
  chrome.sidePanel.open({ windowId: scheda.windowId }).catch(() => {});
  chrome.runtime.sendMessage({ gianai: 'icona' }).catch(() => {});
});
