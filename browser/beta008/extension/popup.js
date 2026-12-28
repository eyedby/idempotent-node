'use strict';document.getElementById('open').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('panel.html')});
