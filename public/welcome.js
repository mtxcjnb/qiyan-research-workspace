(() => {
  if (document.currentScript?.hasAttribute('data-workspace-entry')) {
    if (location.protocol === 'file:') {
      location.replace('start-workspace.html' + location.hash);
      return;
    }
    // Existing workspace bookmarks use the fragment on the root URL.
    if (!location.hash) location.replace('welcome.html');
  }
})();
