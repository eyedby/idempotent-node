'use strict';
const status = document.getElementById('status');
const api = typeof browser !== 'undefined' ? browser : chrome;
function openPage(url) {
  status.textContent = '';
  try {
    if (typeof browser !== 'undefined') {
      Promise.resolve(api.tabs.create({url})).catch(() => { status.textContent = 'Could not open tab.'; });
    } else {
      api.tabs.create({url}, () => { if (api.runtime.lastError) status.textContent = 'Could not open tab.'; });
    }
  } catch (_) { status.textContent = 'Could not open tab.'; }
}
document.getElementById('panel').addEventListener('click', () => openPage(api.runtime.getURL('panel.html')));
document.getElementById('probe').addEventListener('click', () => openPage('https://beta.keepaion.com/connection-test.html'));
