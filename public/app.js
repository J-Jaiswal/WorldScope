'use strict';

(function () {
  var loadingPanel = document.getElementById('loading-panel');
  var storyList = document.getElementById('story-list');
  var activeTab = document.querySelector('.tab-item.is-active');

  // Keep the active tab scrolled comfortably into view on small screens
  if (activeTab && typeof activeTab.scrollIntoView === 'function') {
    activeTab.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  function showLoading() {
    if (loadingPanel && storyList) {
      storyList.hidden = true;
      loadingPanel.hidden = false;
    }
  }

  function resetLoading() {
    if (loadingPanel && storyList) {
      loadingPanel.hidden = true;
      storyList.hidden = false;
    }
  }

  // Show skeleton state immediately during tab navigation or refresh
  document.addEventListener('click', function (event) {
    var link = event.target.closest('a[data-tab-link], a[data-refresh-link]');
    if (!link) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    showLoading();
  });

  // Restore content cleanly if navigating back via bfcache
  window.addEventListener('pageshow', resetLoading);
})();
