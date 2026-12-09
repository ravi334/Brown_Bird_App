if('serviceWorker' in navigator&&!window.AndroidBridge&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
